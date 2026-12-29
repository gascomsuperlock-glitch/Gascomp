import "server-only";
import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import { fromSqlTime, isDuplicateKey, mysqlRun, mysqlTransaction, toSqlTime } from "@/shared/integrations/mysql/server";
import { readPrivateFile, removePrivateFiles, writePrivateFile } from "@/shared/storage/private-files";
import { DUPLICATE_CLAIM_ERROR, normalizeClaimIdentity, purchaseDateError } from "../model/claim-eligibility";
import { allowedExtension, evidenceInputs } from "../model/evidence";
import type { WarrantyTicketInput } from "../model/input";
import type { ExportDateBasis } from "../model/ticket-export";
import type { WarrantyEvidence, WarrantyEvidenceKind, WarrantySolution, WarrantyTicket, WarrantyTicketStatus } from "../model/types";
import { uploadClaimEvidence } from "./claim-storage";
import { byteRange } from "@/shared/lib/byte-range";
import { evidenceHeaders } from "./evidence-response";

// One claim per order number and SKU. The unique key also covers deleted tickets.
export function claimKey(orderNumber: string, sku: string) {
  return createHash("sha256").update(JSON.stringify([normalizeClaimIdentity(orderNumber), normalizeClaimIdentity(sku)])).digest("hex");
}

export async function saveMysqlTicket(input: WarrantyTicketInput, ticketId: string, submittedAt: string) {
  const key = claimKey(input.orderNumber, input.sku);
  const existing = await mysqlRun((db) => db.rows("SELECT 1 FROM warranty_tickets WHERE claim_key = ?", [key]));
  if (existing.length) throw new Error(DUPLICATE_CLAIM_ERROR);

  const items = evidenceInputs(input).map((item) => ({
    file: item.file,
    metadata: {
      id: `${ticketId}-${item.id}`, kind: item.kind, originalName: path.basename(item.file.name).slice(0, 255),
      storagePath: `warranty/${ticketId}/${item.id}-${randomBytes(5).toString("hex")}${allowedExtension(item.file, item.kind)}`,
      mimeType: item.file.type, size: item.file.size,
    },
  }));
  const evidence: WarrantyEvidence[] = items.map((item) => item.metadata);
  const paths = items.map((item) => item.metadata.storagePath);
  try {
    // The ticket row is written last, so the inbox never lists a ticket without its evidence.
    await uploadClaimEvidence(items, (item) => writePrivateFile(item.metadata.storagePath, item.file));
    // The upload can cross midnight in Jakarta, so the purchase date is checked again here.
    const dateError = purchaseDateError(input.purchaseDate);
    if (dateError) throw new Error(dateError);
    const time = toSqlTime(submittedAt);
    await mysqlTransaction(async (db) => {
      await db.write(
        `INSERT INTO warranty_tickets (ticket_id, claim_key, status, submitted_at, updated_at, customer_name, customer_email, customer_whatsapp,
          product_name, sku, store, purchase_date, order_number, purchase_price, problem) VALUES (?, ?, 'new', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [ticketId, key, time, time, input.name, input.email, input.whatsapp, input.product, input.sku, input.store, input.purchaseDate, input.orderNumber, input.purchasePrice, input.problem],
      );
      for (const { metadata } of items) {
        await db.write(
          "INSERT INTO warranty_evidence (id, ticket_id, kind, original_name, storage_path, mime_type, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          [metadata.id, ticketId, metadata.kind, metadata.originalName, metadata.storagePath, metadata.mimeType, metadata.size, time],
        );
      }
    });
  } catch (error) {
    // A lost connection during commit leaves the result unknown. Delete the files only when the
    // ticket is confirmed absent; otherwise a saved ticket could lose its evidence. The claim key tells
    // this ticket from an older one with the same number; the lock waits for a commit still in progress.
    const saved = await mysqlRun((db) => db.rows("SELECT 1 FROM warranty_tickets WHERE ticket_id = ? AND claim_key = ? FOR UPDATE", [ticketId, key])).then((rows) => rows.length > 0, () => null);
    if (saved === false) await removePrivateFiles(paths).catch(() => console.error("Warranty claim cleanup failed; reconcile incomplete evidence."));
    if (saved === null) console.error("Warranty claim result is unknown; evidence was kept.", { ticketId });
    if (!saved) throw isDuplicateKey(error, "warranty_tickets_claim") ? new Error(DUPLICATE_CLAIM_ERROR) : error;
  }
  return {
    ticketId, status: "new" as const, submittedAt, updatedAt: submittedAt,
    customer: { name: input.name, email: input.email, whatsapp: input.whatsapp },
    product: { name: input.product, sku: input.sku },
    purchase: { store: input.store, date: input.purchaseDate, orderNumber: input.orderNumber, price: input.purchasePrice },
    problem: input.problem, evidence,
  };
}

export async function listMysqlTickets(bounds?: { start: string; end: string }, basis: ExportDateBasis = "submitted"): Promise<WarrantyTicket[]> {
  const column = basis === "solution" ? "solution_at" : "submitted_at";
  const [tickets, evidence] = await mysqlRun(async (db) => [
    await db.rows(
      `SELECT * FROM warranty_tickets WHERE deleted_at IS NULL${bounds ? ` AND ${column} >= ? AND ${column} < ?` : ""} ORDER BY submitted_at DESC, ticket_id`,
      bounds ? [toSqlTime(bounds.start), toSqlTime(bounds.end)] : [],
    ),
    // Exports do not use evidence.
    bounds ? [] : await db.rows("SELECT e.* FROM warranty_evidence e JOIN warranty_tickets t ON t.ticket_id = e.ticket_id WHERE t.deleted_at IS NULL ORDER BY e.id"),
  ]);
  const byTicket = Map.groupBy(evidence, (row) => String(row.ticket_id));
  return tickets.map((row) => ({
    ticketId: String(row.ticket_id), status: row.status as WarrantyTicketStatus,
    solution: row.solution as WarrantySolution | null,
    solutionAt: row.solution_at ? fromSqlTime(row.solution_at) : null,
    submittedAt: fromSqlTime(row.submitted_at), updatedAt: fromSqlTime(row.updated_at),
    customer: { name: String(row.customer_name), email: String(row.customer_email), whatsapp: String(row.customer_whatsapp) },
    product: { id: row.product_id ? String(row.product_id) : undefined, name: String(row.product_name), sku: String(row.sku) },
    purchase: { store: String(row.store), date: String(row.purchase_date), orderNumber: String(row.order_number), price: Number(row.purchase_price) },
    problem: String(row.problem),
    evidence: (byTicket.get(String(row.ticket_id)) ?? []).map((item) => ({
      id: String(item.id), kind: item.kind as WarrantyEvidenceKind, originalName: String(item.original_name),
      storagePath: String(item.storage_path), mimeType: String(item.mime_type), size: Number(item.size_bytes),
    })),
  }));
}

export async function updateMysqlTicketStatus(ticketId: string, status: WarrantyTicketStatus | undefined, solution: WarrantySolution | undefined) {
  return mysqlTransaction(async (db) => {
    const [row] = await db.rows("SELECT status, solution, solution_at FROM warranty_tickets WHERE ticket_id = ? AND deleted_at IS NULL FOR UPDATE", [ticketId]);
    if (!row) throw new Error("Ticket not found.");
    const updatedAt = new Date().toISOString();
    // Status-only updates and re-saving the same solution keep the recorded solution time.
    const solutionAt = solution !== undefined && solution !== row.solution ? toSqlTime(updatedAt) : row.solution_at as string | null;
    await db.write(
      "UPDATE warranty_tickets SET status = ?, solution = ?, solution_at = ?, updated_at = ? WHERE ticket_id = ?",
      [status ?? String(row.status), solution ?? row.solution as string | null, solutionAt, toSqlTime(updatedAt), ticketId],
    );
    return updatedAt;
  });
}

// The row and its evidence stay, so a deleted claim still blocks a duplicate.
export async function deleteMysqlTicket(ticketId: string) {
  const time = toSqlTime(new Date().toISOString());
  await mysqlRun((db) => db.write("UPDATE warranty_tickets SET deleted_at = ?, updated_at = ? WHERE ticket_id = ? AND deleted_at IS NULL", [time, time, ticketId]));
}

export async function mysqlEvidenceResponse(request: Request, ticketId: string, evidenceId: string) {
  try {
    const [row] = await mysqlRun((db) => db.rows(
      `SELECT e.original_name, e.storage_path, e.mime_type, e.size_bytes FROM warranty_evidence e
        JOIN warranty_tickets t ON t.ticket_id = e.ticket_id WHERE e.ticket_id = ? AND e.id = ? AND t.deleted_at IS NULL`,
      [ticketId, evidenceId],
    ));
    if (!row) return null;
    const size = Number(row.size_bytes);
    const headers = evidenceHeaders(request, { size, name: String(row.original_name), mimeType: String(row.mime_type) });
    const range = byteRange(request.method === "HEAD" || request.headers.has("if-range") ? null : request.headers.get("range"), size);
    if (range === "unsatisfiable") {
      headers.set("Content-Range", `bytes */${size}`);
      headers.set("Content-Length", "0");
      return new Response(null, { status: 416, headers });
    }
    const body = await readPrivateFile(String(row.storage_path), size, range, request.signal);
    if (!body) return null;
    if (request.method === "HEAD") {
      await body.cancel();
      return new Response(null, { headers });
    }
    if (range) {
      headers.set("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
      headers.set("Content-Length", String(range.end - range.start + 1));
    }
    return new Response(body, { status: range ? 206 : 200, headers });
  } catch (error) {
    console.error("Warranty evidence read failed", { code: (error as { code?: unknown } | null)?.code });
    return new Response("Evidence is temporarily unavailable. Please retry.", { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
