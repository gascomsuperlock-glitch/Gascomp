import assert from "node:assert/strict";
import { readFile, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { closeDatabase, faults, filesRoot, resetDatabase, storedFiles } from "../../../shared/integrations/mysql/test-database.mjs";

const service = await import("./ticket-service.ts");
const store = await import("./mysql-ticket-store.ts");
const { DUPLICATE_CLAIM_ERROR } = await import("../model/claim-eligibility.ts");
beforeEach(resetDatabase);
after(closeDatabase);

const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
const file = (name, content, type) => new File([content], name, { type });
const claim = (change = {}) => ({
  name: "Local test", email: "test@example.invalid", whatsapp: "08123456789", product: "Kompor uji 🔥", sku: "LOCAL-1", store: "Local",
  purchaseDate: today, orderNumber: "ORDER-1", purchasePrice: 1_250_000, problem: "Synthetic test only",
  invoice: file("invoice.pdf", "invoice", "application/pdf"), damagePhotos: [file("a.png", "photo-a", "image/png"), file("b.png", "photo-b", "image/png")],
  damageVideo: file("clip.mp4", "0123456789", "video/mp4"), ...change,
});
const save = (id, change, time = "2026-12-28T03:04:05.678Z") => store.saveMysqlTicket(claim(change), id, time);
const evidence = (ticketId, evidenceId, init) => store.mysqlEvidenceResponse(new Request("https://example.test/file", init), ticketId, evidenceId);

test("a saved claim is listed with its evidence and exact times", async () => {
  const saved = await service.saveWarrantyTicket(claim());
  const [ticket, ...others] = await service.listWarrantyTickets();
  assert.equal(others.length, 0);
  assert.equal(ticket.ticketId, saved.ticketId);
  assert.equal(ticket.submittedAt, saved.submittedAt);
  assert.equal(ticket.updatedAt, saved.submittedAt);
  assert.equal(ticket.status, "new");
  assert.equal(ticket.solution, null);
  assert.equal(ticket.solutionAt, null);
  assert.deepEqual(ticket.product, { id: undefined, name: "Kompor uji 🔥", sku: "LOCAL-1" });
  assert.deepEqual(ticket.purchase, { store: "Local", date: today, orderNumber: "ORDER-1", price: 1_250_000 });
  assert.deepEqual(ticket.evidence.map((item) => [item.kind, item.originalName, item.size]).sort(), [["invoice", "invoice.pdf", 7], ["photo", "a.png", 7], ["photo", "b.png", 7], ["video", "clip.mp4", 10]]);
  assert.deepEqual(await storedFiles(), ticket.evidence.map((item) => item.storagePath).sort());
  const target = path.join(filesRoot, ticket.evidence.find((item) => item.kind === "video").storagePath);
  assert.equal(await readFile(target, "utf8"), "0123456789");
  assert.equal((await stat(target)).mode & 0o777, 0o600);
});

test("one claim per order number and SKU, ignoring case and outer spaces, even after deletion", async () => {
  await save("GWC-20261228-AAAAAA");
  const files = await storedFiles();
  await assert.rejects(save("GWC-20261228-BBBBBB", { orderNumber: " order-1 ", sku: "local-1" }), { message: DUPLICATE_CLAIM_ERROR });
  await service.deleteWarrantyTicket("GWC-20261228-AAAAAA");
  assert.deepEqual(await service.listWarrantyTickets(), []);
  assert.equal(await evidence("GWC-20261228-AAAAAA", "GWC-20261228-AAAAAA-invoice"), null);
  await assert.rejects(save("GWC-20261228-CCCCCC"), { message: DUPLICATE_CLAIM_ERROR });
  assert.deepEqual(await storedFiles(), files);
  await save("GWC-20261228-DDDDDD", { sku: "LOCAL-2" });
  assert.equal((await service.listWarrantyTickets()).length, 1);
});

test("simultaneous duplicate claims save once and keep only the winner's evidence", async () => {
  const results = await Promise.allSettled([save("GWC-20261228-AAAAAA"), save("GWC-20261228-BBBBBB")]);
  assert.deepEqual(results.map((result) => result.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(results.find((result) => result.status === "rejected").reason.message, DUPLICATE_CLAIM_ERROR);
  const [ticket] = await service.listWarrantyTickets();
  assert.deepEqual(await storedFiles(), ticket.evidence.map((item) => item.storagePath).sort());
});

test("a failed evidence upload leaves no ticket and no files", async () => {
  const broken = file("b.png", "photo-b", "image/png");
  broken.stream = () => new ReadableStream({ start(controller) { controller.error(new Error("Upload failed")); } });
  await assert.rejects(save("GWC-20261228-AAAAAA", { damagePhotos: [file("a.png", "photo-a", "image/png"), broken] }), /Upload failed/);
  assert.deepEqual(await service.listWarrantyTickets(), []);
  assert.deepEqual(await storedFiles(), []);
});

test("evidence is stored before the ticket is written", async () => {
  let filesAtInsert;
  faults.sql = (sql) => { if (sql.includes("INSERT INTO warranty_tickets")) filesAtInsert = storedFiles(); return false; };
  await save("GWC-20261228-AAAAAA");
  assert.equal((await filesAtInsert).length, 4);
});

test("a rolled back claim removes its files", async () => {
  faults.commit = "before";
  await assert.rejects(save("GWC-20261228-AAAAAA"), /Connection lost/);
  assert.deepEqual(await service.listWarrantyTickets(), []);
  assert.deepEqual(await storedFiles(), []);
});

test("a claim that was committed before the connection dropped succeeds and keeps its files", async () => {
  faults.commit = "after";
  assert.equal((await save("GWC-20261228-AAAAAA")).ticketId, "GWC-20261228-AAAAAA");
  assert.equal((await service.listWarrantyTickets()).length, 1);
  assert.equal((await storedFiles()).length, 4);
});

test("files are kept when the result of a claim cannot be verified", async () => {
  faults.commit = "after";
  faults.sql = (sql) => sql.includes("WHERE ticket_id = ? AND claim_key = ?");
  await assert.rejects(save("GWC-20261228-AAAAAA"), /Connection lost/);
  assert.equal((await storedFiles()).length, 4);
});

test("only a changed solution moves the solution time", async () => {
  const id = "GWC-20261228-AAAAAA";
  await save(id);
  await service.updateWarrantyTicketStatus(id, "reviewing", undefined);
  let [ticket] = await service.listWarrantyTickets();
  assert.equal(ticket.status, "reviewing");
  assert.equal(ticket.solutionAt, null);
  const solvedAt = await service.updateWarrantyTicketStatus(id, undefined, "spare_part");
  await new Promise((resolve) => setTimeout(resolve, 5));
  const closedAt = await service.updateWarrantyTicketStatus(id, "closed", "spare_part");
  [ticket] = await service.listWarrantyTickets();
  assert.deepEqual([ticket.status, ticket.solution, ticket.solutionAt, ticket.updatedAt], ["closed", "spare_part", solvedAt, closedAt]);
  assert.notEqual(solvedAt, closedAt);
  await service.deleteWarrantyTicket(id);
  await assert.rejects(service.updateWarrantyTicketStatus(id, "new", undefined), /not found/);
  await assert.rejects(service.updateWarrantyTicketStatus("GWC-20261228-FFFFFF", "new", undefined), /not found/);
});

test("exports use the chosen date with an exclusive end", async () => {
  await save("GWC-20261227-AAAAAA", { orderNumber: "1" }, "2026-12-26T17:00:00.000Z");
  await save("GWC-20261228-BBBBBB", { orderNumber: "2" }, "2026-12-27T17:00:00.000Z");
  const day = { start: "2026-12-26T17:00:00.000Z", end: "2026-12-27T17:00:00.000Z" };
  assert.deepEqual((await service.listWarrantyTicketsForRange(day, "submitted")).map((ticket) => ticket.ticketId), ["GWC-20261227-AAAAAA"]);
  assert.deepEqual(await service.listWarrantyTicketsForRange(day, "solution"), []);
  const solvedAt = await service.updateWarrantyTicketStatus("GWC-20261228-BBBBBB", undefined, "trade_in");
  const solved = { start: solvedAt, end: new Date(Date.parse(solvedAt) + 1).toISOString() };
  assert.deepEqual((await service.listWarrantyTicketsForRange(solved, "solution")).map((ticket) => ticket.ticketId), ["GWC-20261228-BBBBBB"]);
});

test("evidence supports full, partial and metadata-only requests", async () => {
  const id = "GWC-20261228-AAAAAA";
  await save(id);
  const full = await evidence(id, `${id}-video`);
  assert.equal(full.status, 200);
  assert.equal(full.headers.get("content-type"), "video/mp4");
  assert.match(full.headers.get("cache-control"), /private/);
  assert.equal(await full.text(), "0123456789");
  const part = await evidence(id, `${id}-video`, { headers: { Range: "bytes=2-5" } });
  assert.deepEqual([part.status, part.headers.get("content-range"), part.headers.get("content-length"), await part.text()], [206, "bytes 2-5/10", "4", "2345"]);
  const beyond = await evidence(id, `${id}-video`, { headers: { Range: "bytes=10-" } });
  assert.deepEqual([beyond.status, beyond.headers.get("content-range")], [416, "bytes */10"]);
  const head = await evidence(id, `${id}-video`, { method: "HEAD" });
  assert.deepEqual([head.status, head.headers.get("content-length"), head.body], [200, "10", null]);
  assert.equal(await evidence("GWC-20261228-BBBBBB", `${id}-video`), null);
  const [ticket] = await service.listWarrantyTickets();
  await unlink(path.join(filesRoot, ticket.evidence.find((item) => item.kind === "video").storagePath));
  assert.equal(await evidence(id, `${id}-video`), null);
});

test("a database failure while reading evidence is reported as temporary", async () => {
  await save("GWC-20261228-AAAAAA");
  faults.sql = (sql) => sql.includes("FROM warranty_evidence");
  assert.equal((await evidence("GWC-20261228-AAAAAA", "GWC-20261228-AAAAAA-video")).status, 503);
});

test("a repeated ticket number is an error, not another customer's ticket", async () => {
  await save("GWC-20261228-AAAAAA");
  const files = await storedFiles();
  await assert.rejects(save("GWC-20261228-AAAAAA", { orderNumber: "ORDER-2" }));
  const tickets = await service.listWarrantyTickets();
  assert.deepEqual(tickets.map((ticket) => ticket.purchase.orderNumber), ["ORDER-1"]);
  assert.deepEqual(await storedFiles(), files);
});
