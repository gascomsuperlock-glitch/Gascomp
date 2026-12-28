import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

const id = "RES-11111111-2222-3333-4444-555555555555";
const input = { customerName: "Test Customer", whatsapp: "", orderNumber: "TEST-001", store: "Test Store", productName: "Test Product", sku: "", problem: "Missing part", resolution: "spare_part" };
const record = { ...input, id, version: 1, createdAt: "2026-01-01T17:00:00.000Z", updatedAt: "2026-01-01T17:00:00.000Z" };
const state = {};
globalThis.resolutionRouteTest = state;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
    if (specifier === "@/features/auth/server/session") return { url: "data:text/javascript,export async function getAdminSession(){return globalThis.resolutionRouteTest.authenticated}", shortCircuit: true };
    if (specifier === "./record-store") return { url: "data:text/javascript," + encodeURIComponent(`
      const state = globalThis.resolutionRouteTest;
      export class ResolutionConflict extends Error {}
      function call(name, args) { state.calls.push([name, ...args]); if (state.fail) throw new Error('Storage unavailable'); }
      export async function listResolutionRecords(...args) { call('list', args); return state.records; }
      export async function listResolutionRecordsForRange(...args) { call('range', args); return state.records; }
      export async function createResolutionRecord(...args) { call('create', args); if(state.conflict) throw new ResolutionConflict(); return { record: state.record, created: state.created }; }
      export async function updateResolutionRecord(...args) { call('update', args); return state.update; }
      export async function deleteResolutionRecord(...args) { call('delete', args); }
    `), shortCircuit: true };
    if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) return next(specifier + ".ts", context);
    return next(specifier, context);
  },
});
const { getResolutionRecords, postResolutionRecord, patchResolutionRecord, deleteResolutionRecordRoute, getResolutionExport } = await import("./admin-route.ts");
hooks.deregister();
beforeEach(() => Object.assign(state, { authenticated: true, calls: [], records: [record], record, created: true, conflict: false, fail: false, update: { status: "updated", record } }));
function request(method = "POST", body = { id, version: 1, ...input }, options = {}) {
  return new Request("https://support.test/admin/resolution/records", {
    method, headers: { origin: "https://support.test", "content-type": "application/json", ...options.headers },
    ...(method === "DELETE" ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
}
function exportRequest(query = "start=2026-01-01&end=2026-01-02") {
  return new Request("https://support.test/admin/resolution/export?" + query);
}
function checkHeaders(response) {
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
}
async function expectError(response, status, message, extra = {}) {
  assert.equal(response.status, status);
  checkHeaders(response);
  assert.deepEqual(await response.json(), { error: message, ...extra });
}
const mutations = [
  (body, options) => postResolutionRecord(request("POST", body, options)),
  (body, options) => patchResolutionRecord(request("PATCH", body, options), id),
];

test("all five handlers reject expired sessions before body or store access", async () => {
  state.authenticated = false;
  const calls = [() => getResolutionRecords(), () => postResolutionRecord(request("POST", "broken", { headers: { origin: "invalid" } })), () => patchResolutionRecord(request("PATCH"), "invalid"), () => deleteResolutionRecordRoute(request("DELETE"), "invalid"), () => getResolutionExport(exportRequest("invalid"))];
  for (const call of calls) await expectError(await call(), 401, "Your admin session has expired. Sign in again.");
  assert.deepEqual(state.calls, []);
});
test("mutations require the exact verified origin before ID and content validation", async () => {
  for (const origin of ["https://evil.test", "null", "https://support.test/", ""]) {
    for (const mutate of mutations) await expectError(await mutate("broken", { headers: { origin } }), 403, "This request could not be verified.");
    await expectError(await deleteResolutionRecordRoute(request("DELETE", undefined, { headers: { origin } }), "invalid"), 403, "This request could not be verified.");
  }
  await expectError(await patchResolutionRecord(request("PATCH", "broken", { headers: { "content-type": "text/plain" } }), "invalid"), 404, "Record not found.");
  assert.deepEqual(state.calls, []);
});
test("POST and PATCH reject media types, oversized UTF-8 bodies, malformed JSON and invalid shapes", async () => {
  for (const mutate of mutations) {
    await expectError(await mutate(undefined, { headers: { "content-type": "text/plain" } }), 415, "Send the record as JSON.");
    for (const body of ["x".repeat(32_769), "é".repeat(16_385)]) await expectError(await mutate(body), 413, "The request is too large.");
    for (const body of ["{", "null", "[]", "true", ""]) await expectError(await mutate(body), 400, "The record details could not be read.");
  }
  assert.deepEqual(state.calls, []);
});
test("the stream limit accepts exactly 32768 bytes and rejects chunked overflow", async () => {
  const json = JSON.stringify({ id, ...input });
  assert.equal((await postResolutionRecord(request("POST", json.padEnd(32_768)))).status, 201);
  let cancelled = false;
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(16_384)); controller.enqueue(new Uint8Array(16_385)); }, cancel() { cancelled = true; } });
  const req = new Request("https://support.test/admin/resolution/records", { method: "POST", headers: { origin: "https://support.test", "content-type": "application/json" }, body: stream, duplex: "half" });
  await expectError(await postResolutionRecord(req), 413, "The request is too large.");
  assert.equal(cancelled, true);
  assert.equal(state.calls.length, 1);
});
test("body deadline cancels a stalled stream without calling the store", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let cancelled = false;
  const req = new Request("https://support.test/admin/resolution/records", { method: "POST", headers: { origin: "https://support.test", "content-type": "application/json" }, body: new ReadableStream({ cancel() { cancelled = true; } }), duplex: "half" });
  const pending = postResolutionRecord(req);
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(10_000);
  await expectError(await pending, 400, "The record details could not be read.");
  assert.equal(cancelled, true);
  assert.deepEqual(state.calls, []);
});
test("ID and version are checked before field validation", async () => {
  for (const value of [undefined, "../../x", "RES-AAAAAAAA-2222-3333-4444-555555555555", 1]) await expectError(await postResolutionRecord(request("POST", { id: value })), 400, "The record details could not be read.");
  for (const version of [undefined, 0, -1, 1.5, "1", Number.MAX_SAFE_INTEGER + 1, null]) await expectError(await patchResolutionRecord(request("PATCH", { version }), id), 400, "The record details could not be read.");
  assert.deepEqual(state.calls, []);
});
test("invalid fields return fieldErrors and never reach storage", async () => {
  for (const mutate of mutations) {
    await expectError(await mutate({ id, version: 1, ...input, customerName: "" }), 400, "Check the highlighted fields.", { fieldErrors: { customerName: "Enter a customer name of 2 to 120 characters." } });
  }
  assert.deepEqual(state.calls, []);
});
test("POST returns created, replay and conflict responses and stores normalized input only", async () => {
  let response = await postResolutionRecord(request("POST", { id, ...input, customerName: "  Test   Customer ", ignored: true }));
  assert.equal(response.status, 201); checkHeaders(response);
  assert.deepEqual(await response.json(), { record });
  assert.deepEqual(state.calls, [["create", id, input]]);
  state.created = false;
  response = await postResolutionRecord(request());
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), { record });
  state.conflict = true;
  await expectError(await postResolutionRecord(request()), 409, "This record ID was already used for different details. Start a new record.");
});
test("PATCH returns updated, missing and conflict with the latest record", async () => {
  const response = await patchResolutionRecord(request("PATCH"), id);
  assert.equal(response.status, 200); checkHeaders(response); assert.deepEqual(await response.json(), { record });
  assert.deepEqual(state.calls, [["update", id, 1, input]]);
  state.update = { status: "missing" };
  await expectError(await patchResolutionRecord(request("PATCH"), id), 404, "Record not found.");
  const latest = { ...record, version: 2 };
  state.update = { status: "conflict", record: latest };
  await expectError(await patchResolutionRecord(request("PATCH"), id), 409, "This record was changed by someone else. Review the latest version before saving again.", { record: latest });
});
test("DELETE is bodyless, idempotent and validates the ID before storage", async () => {
  await expectError(await deleteResolutionRecordRoute(request("DELETE"), "../../x"), 404, "Record not found.");
  assert.deepEqual(state.calls, []);
  for (let i = 0; i < 2; i++) {
    const response = await deleteResolutionRecordRoute(request("DELETE", undefined, { headers: { "content-type": "text/plain" } }), id);
    assert.equal(response.status, 204); checkHeaders(response); assert.equal(await response.text(), "");
  }
  assert.deepEqual(state.calls, [["delete", id], ["delete", id]]);
});
test("GET preserves the newest-first list returned by storage", async () => {
  state.records = [{ ...record, id: "RES-aaaaaaaa-2222-3333-4444-555555555555", createdAt: "2026-02-01T00:00:00.000Z" }, record];
  const response = await getResolutionRecords();
  assert.equal(response.status, 200); checkHeaders(response);
  assert.deepEqual(await response.json(), { records: state.records });
});
test("export rejects missing, invalid, reversed and future dates before storage", async () => {
  for (const query of ["", "start=bad&end=2026-01-02", "start=2026-02-30&end=2026-03-01", "start=2026-01-02&end=2026-01-01", "start=9999-01-01&end=9999-01-02"]) await expectError(await getResolutionExport(exportRequest(query)), 400, "Select valid dates, with the end on or after the start and no later than today.");
  assert.deepEqual(state.calls, []);
});
test("empty export includes all of the final Jakarta day and CSV download headers", async () => {
  state.records = [];
  const response = await getResolutionExport(exportRequest());
  assert.equal(response.status, 200); checkHeaders(response);
  assert.equal(response.headers.get("content-type"), "text/csv; charset=utf-8");
  assert.equal(response.headers.get("content-disposition"), 'attachment; filename="resolution-records-2026-01-01-to-2026-01-02.csv"');
  assert.equal(response.headers.get("x-record-count"), "0");
  assert.deepEqual(state.calls, [["range", { start: "2025-12-31T17:00:00.000Z", end: "2026-01-02T17:00:00.000Z" }]]);
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [239, 187, 191]);
  assert.match(new TextDecoder().decode(bytes), /^"Date","Name","Phone"/);
});
test("every storage failure returns its exact 503 response without internal details", async () => {
  state.fail = true;
  await expectError(await getResolutionRecords(), 503, "Resolution records could not be loaded.");
  for (const mutate of mutations) await expectError(await mutate(), 503, "The record could not be saved. Refresh the list before retrying.");
  await expectError(await deleteResolutionRecordRoute(request("DELETE"), id), 503, "The record could not be deleted. Please retry.");
  await expectError(await getResolutionExport(exportRequest()), 503, "The export could not be prepared. Please try again.");
});
