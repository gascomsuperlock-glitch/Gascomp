import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { closeDatabase, faults, resetDatabase, usesMariaDb } from "./test-database.mjs";

const { fromSqlTime, isMysqlConfigured, mysqlRun, mysqlTransaction, toSqlTime } = await import("./server.ts");
const { MYSQL_MIGRATIONS } = await import("./schema.ts");
beforeEach(resetDatabase);
after(closeDatabase);

const migrations = () => mysqlRun((db) => db.rows("SELECT id FROM gascomp_migrations ORDER BY id"));

test("the schema is applied once, also for simultaneous first requests", async () => {
  await Promise.all([migrations(), migrations(), migrations()]);
  assert.deepEqual((await migrations()).map((row) => row.id), MYSQL_MIGRATIONS.map((migration) => migration.id));
  if (!usesMariaDb) assert.equal(faults.statements.filter((sql) => sql.includes("CREATE TABLE IF NOT EXISTS warranty_tickets")).length, 1);
});

test("a failed schema update is retried by the next request", { skip: usesMariaDb }, async () => {
  faults.sql = (sql) => sql.includes("care_direct_reports");
  await assert.rejects(migrations(), /Connection lost/);
  faults.sql = null;
  assert.equal((await migrations()).length, MYSQL_MIGRATIONS.length);
});

test("a failed transaction leaves nothing behind", async () => {
  const insert = (db) => db.write("INSERT INTO care_direct_reports (id, created_at, record) VALUES (?, ?, ?)", ["CD-test", toSqlTime("2026-12-28T00:00:00.000Z"), "{}"]);
  await assert.rejects(mysqlTransaction(async (db) => { await insert(db); throw new Error("stop"); }), /stop/);
  const count = () => mysqlRun((db) => db.rows("SELECT id FROM care_direct_reports"));
  assert.equal((await count()).length, 0);
  await mysqlTransaction(insert);
  assert.equal((await count()).length, 1);
});

test("the database refuses values outside the allowed lists", async () => {
  await assert.rejects(mysqlRun((db) => db.write("INSERT INTO care_direct_reports (id, created_at, record) VALUES (?, ?, ?)", ["CD-test", toSqlTime(new Date().toISOString()), "not json"])));
});

test("times keep their UTC milliseconds", () => {
  assert.equal(toSqlTime("2026-12-28T07:04:05.678+07:00"), "2026-12-28 00:04:05.678");
  assert.equal(fromSqlTime("2026-12-28 00:04:05.678"), "2026-12-28T00:04:05.678Z");
});

test("incomplete settings or another data service never connect", async () => {
  assert.equal(isMysqlConfigured(), true);
  process.env.GASCOMP_MYSQL_PASSWORD = "";
  assert.equal(isMysqlConfigured(), false);
  process.env.GASCOMP_DATA_SERVICE = "supabase";
  assert.equal(isMysqlConfigured(), false);
});
