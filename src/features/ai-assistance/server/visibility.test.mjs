import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { closeDatabase, faults, resetDatabase } from "../../../shared/integrations/mysql/test-database.mjs";

const { mysqlRun, toSqlTime } = await import("../../../shared/integrations/mysql/server.ts");
let instance = 0;
// Each import with a new query is a fresh process: no remembered result.
const start = async () => (await import(`./visibility.ts?${++instance}`)).isAssistantShown;
const setWorker = (ready, heartbeat) => mysqlRun((db) => db.write("UPDATE ai_assistance_runtime SET paused = 0, knowledge_ready = 1, snapshot = '{}', snapshot_version = 'v', worker_ready = ?, worker_version = 'v', heartbeat_at = ?", [ready ? 1 : 0, toSqlTime(new Date(heartbeat).toISOString())]));
beforeEach(async () => { await resetDatabase(); process.env.GASCOMP_AI_ASSISTANCE_ENABLED = "true"; });
after(async () => { delete process.env.GASCOMP_AI_ASSISTANCE_ENABLED; await closeDatabase(); });

test("the assistant replaces WhatsApp only while its worker can answer", async () => {
  assert.equal(await (await start())(), false);
  await setWorker(true, Date.now());
  assert.equal(await (await start())(), true);
  await setWorker(true, Date.now() - 3_600_000);
  assert.equal(await (await start())(), false);
  await setWorker(false, Date.now());
  assert.equal(await (await start())(), false);
});

test("without the switch or a service the database is never asked", async () => {
  await setWorker(true, Date.now());
  faults.statements = [];
  process.env.GASCOMP_AI_ASSISTANCE_ENABLED = "false";
  assert.equal(await (await start())(), false);
  process.env.GASCOMP_AI_ASSISTANCE_ENABLED = "true";
  delete process.env.GASCOMP_DATA_SERVICE;
  assert.equal(await (await start())(), false);
  assert.ok(!faults.statements.some((sql) => /runtime/.test(sql)));
});

test("a database failure keeps WhatsApp and one check serves many pages", async (t) => {
  t.mock.method(console, "error", () => {});
  faults.sql = (sql) => /runtime/.test(sql);
  const shown = await start();
  assert.deepEqual(await Promise.all([shown(), shown(), shown()]), [false, false, false]);
  assert.equal(faults.statements.filter((sql) => /runtime/.test(sql)).length, 1);
});
