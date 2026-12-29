import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, beforeEach, test } from "node:test";
import { closeDatabase, faults, resetDatabase } from "../../../shared/integrations/mysql/test-database.mjs";

const store = await import("./record-store.ts");
const { mysqlRun } = await import("../../../shared/integrations/mysql/server.ts");
beforeEach(resetDatabase);
after(closeDatabase);

const newId = () => `RES-${randomUUID()}`;
const input = (change = {}) => ({ customerName: "Synthetic Customer", whatsapp: "628123456789", orderNumber: "ORDER-1", store: "Test Store", productName: "Test “Product” 🔥", sku: "SKU-1", problem: "Line one\nLine two", resolution: "spare_part", ...change });

test("a record is created once, even when the same request is sent again", async () => {
  const id = newId();
  const first = await store.createResolutionRecord(id, input());
  assert.equal(first.created, true);
  const again = await store.createResolutionRecord(id, input());
  assert.deepEqual(again, { record: first.record, created: false });
  await assert.rejects(store.createResolutionRecord(id, input({ problem: "Different" })), store.ResolutionConflict);
  assert.deepEqual(await store.listResolutionRecords(), [first.record]);
});

test("a change needs the version that the editor loaded", async () => {
  const id = newId();
  await store.createResolutionRecord(id, input());
  const updated = await store.updateResolutionRecord(id, 1, input({ resolution: "wrong_item" }));
  assert.equal(updated.status, "updated");
  assert.equal(updated.record.version, 2);
  assert.equal((await store.updateResolutionRecord(id, 1, input({ resolution: "wrong_item" }))).status, "updated"); // The same request again.
  const stale = await store.updateResolutionRecord(id, 1, input({ problem: "Stale" }));
  assert.equal(stale.status, "conflict");
  assert.equal(stale.record.resolution, "wrong_item");
  await store.deleteResolutionRecord(id);
  assert.equal((await store.updateResolutionRecord(id, 2, input())).status, "missing");
  assert.deepEqual(await store.listResolutionRecords(), []);
});

test("an export covers its start and excludes its end", async () => {
  const at = async (createdAt) => {
    const id = newId();
    await store.createResolutionRecord(id, input());
    await mysqlRun((db) => db.write("UPDATE resolution_records SET created_at = ? WHERE id = ?", [createdAt.replace("T", " ").slice(0, -1), id]));
    return id;
  };
  const late = await at("2026-12-29T16:59:59.999Z");
  const early = await at("2026-12-28T17:00:00.000Z");
  await at("2026-12-29T17:00:00.000Z");
  await at("2026-12-28T16:59:59.999Z");
  const found = await store.listResolutionRecordsForRange({ start: "2026-12-28T17:00:00.000Z", end: "2026-12-29T17:00:00.000Z" });
  assert.deepEqual(found.map(({ id }) => id), [early, late]);
  assert.equal(found[1].createdAt, "2026-12-29T16:59:59.999Z");
});

test("a failed write is reported unless it did reach the database", async () => {
  const id = newId();
  let failed = false;
  faults.sql = (sql) => !failed && /^INSERT INTO resolution/.test(sql) && (failed = true);
  await assert.rejects(store.createResolutionRecord(id, input()), /Connection lost/);
  await store.createResolutionRecord(id, input());
  faults.sql = (sql) => /^UPDATE resolution/.test(sql);
  await assert.rejects(store.updateResolutionRecord(id, 1, input({ sku: "SKU-2" })), /Connection lost/);
  faults.sql = null;
  assert.equal((await store.listResolutionRecords())[0].version, 1);
});

test("two administrators who save one after the other each get their own answer", async () => {
  const id = newId();
  await store.createResolutionRecord(id, input());
  const [first, second] = await Promise.all([
    store.updateResolutionRecord(id, 1, input({ problem: "First" })),
    // Saves on top of the first change as soon as it is stored.
    (async () => {
      let result;
      do { result = await store.updateResolutionRecord(id, 2, input({ problem: "Second" })); } while (result.status !== "updated");
      return result;
    })(),
  ]);
  assert.deepEqual([first.status, first.record.version, first.record.problem], ["updated", 2, "First"]);
  assert.deepEqual([second.record.version, second.record.problem], [3, "Second"]);
});
