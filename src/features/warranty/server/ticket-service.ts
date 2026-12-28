import "server-only";
import { purchaseDateError } from "../model/claim-eligibility";
import { randomBytes } from "node:crypto";
import { isSupabaseConfigured } from "@/shared/integrations/supabase/server";
import { isMysqlService } from "@/shared/lib/data-service";
import type { WarrantyTicketInput } from "../model/input";
import type { WarrantyTicketStatus, WarrantySolution } from "../model/types";
import { ticketExportDate, type ExportDateBasis } from "../model/ticket-export";
import { deleteLocalTicket, saveLocalTicket, listLocalTickets, updateLocalTicketStatus, readLocalEvidence } from "./local-ticket-store";
import { deleteSupabaseTicket, saveSupabaseTicket, listSupabaseTickets, updateSupabaseTicketStatus, readSupabaseEvidence } from "./supabase-ticket-store";
import { deleteMysqlTicket, listMysqlTickets, mysqlEvidenceResponse, saveMysqlTicket, updateMysqlTicketStatus } from "./mysql-ticket-store";
import { supabaseEvidenceResponse } from "./supabase-evidence";
import { evidenceResponse } from "./evidence-response";

function createTicketId() {
  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return `GWC-${date}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export async function saveWarrantyTicket(input: WarrantyTicketInput) {
  const error = purchaseDateError(input.purchaseDate);
  if (error) throw new Error(error);
  const ticketId = createTicketId();
  const submittedAt = new Date().toISOString();
  const save = isMysqlService() ? saveMysqlTicket : isSupabaseConfigured() ? saveSupabaseTicket : saveLocalTicket;
  const ticket = await save(input, ticketId, submittedAt);
  return { ticketId: ticket.ticketId, submittedAt: ticket.submittedAt };
}

export async function listWarrantyTickets() {
  if (isMysqlService()) return listMysqlTickets();
  return isSupabaseConfigured() ? listSupabaseTickets() : listLocalTickets();
}

export async function updateWarrantyTicketStatus(ticketId: string, status: WarrantyTicketStatus | undefined, solution: WarrantySolution | undefined) {
  if (isMysqlService()) return updateMysqlTicketStatus(ticketId, status, solution);
  return isSupabaseConfigured() ? updateSupabaseTicketStatus(ticketId, status, solution) : updateLocalTicketStatus(ticketId, status, solution);
}

export async function readWarrantyEvidence(ticketId: string, evidenceId: string) {
  return isSupabaseConfigured() ? readSupabaseEvidence(ticketId, evidenceId) : readLocalEvidence(ticketId, evidenceId);
}

export async function warrantyEvidenceResponse(request: Request, ticketId: string, evidenceId: string) {
  if (isMysqlService()) return mysqlEvidenceResponse(request, ticketId, evidenceId);
  if (isSupabaseConfigured()) return supabaseEvidenceResponse(request, ticketId, evidenceId);
  const evidence = await readLocalEvidence(ticketId, evidenceId);
  return evidence ? evidenceResponse(request, evidence) : null;
}

export async function deleteWarrantyTicket(ticketId: string) {
  if (isMysqlService()) return deleteMysqlTicket(ticketId);
  return isSupabaseConfigured() ? deleteSupabaseTicket(ticketId) : deleteLocalTicket(ticketId);
}

export async function listWarrantyTicketsForRange(bounds: { start: string; end: string }, basis: ExportDateBasis = "submitted") {
  const tickets = isMysqlService() ? await listMysqlTickets(bounds, basis)
    : isSupabaseConfigured() ? await listSupabaseTickets(bounds, basis) : await listLocalTickets();
  const start = Date.parse(bounds.start);
  const end = Date.parse(bounds.end);
  // Tickets without the chosen date, such as unsolved tickets in solution mode, are left out.
  return tickets.flatMap(ticket => {
    const value = ticketExportDate(ticket, basis);
    const time = value ? Date.parse(value) : NaN;
    return time >= start && time < end ? [{ ticket, time }] : [];
  }).sort((a, b) => a.time - b.time || a.ticket.ticketId.localeCompare(b.ticket.ticketId)).map(item => item.ticket);
}
