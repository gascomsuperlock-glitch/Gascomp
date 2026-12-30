// Test support only. Runs the MySQL stores against a MariaDB server when GASCOMP_MYSQL_TEST_USER is set
// (CI does this), in a new database per test file that is dropped afterwards. Otherwise the same SQL runs
// in an in-memory SQLite database, which does not prove MariaDB types, locking or collation.
import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const source = new URL("../../../", import.meta.url);
const real = process.env.GASCOMP_MYSQL_TEST_USER ? `gascomp_${process.pid}_${Date.now()}_test` : null;

export const faults = { commit: null, sql: null, statements: [] };
export const usesMariaDb = Boolean(real);

registerHooks({ resolve(specifier, context, next) {
  if (specifier === "server-only") return { url: "data:text/javascript,export {};", shortCircuit: true };
  if (specifier === "mysql2/promise" && context.parentURL !== import.meta.url) return { url: import.meta.url, shortCircuit: true };
  const target = specifier.startsWith("@/") ? new URL(specifier.slice(2), source) : specifier.startsWith(".") ? new URL(specifier, context.parentURL) : null;
  if (target && !path.extname(target.pathname) && existsSync(new URL(`${target.href}.ts`))) return { url: `${target.href}.ts`, shortCircuit: true };
  if (specifier.startsWith("@/") && specifier.endsWith(".json")) return next(target.href, context);
  return next(specifier, context);
} });

function toSqlite(sql) {
  return sql
    .replace(/ CHARACTER SET \w+/g, "").replace(/ COLLATE \w+/g, "").replace(/\) ENGINE=.*$/s, ")")
    .replace(/^\s*KEY .*\n/gm, "").replace(/UNIQUE KEY (\w+) \(([\w, ]+)\)/g, "CONSTRAINT $1 UNIQUE ($2)")
    .replace(/,(\s*)\)$/, "$1)").replace(/ (FOR UPDATE|LOCK IN SHARE MODE)$/, "")
    .replace("BIGINT NOT NULL AUTO_INCREMENT", "INTEGER").replace(/^INSERT IGNORE/, "INSERT OR IGNORE");
}

// Children before their parents, so a reset works with foreign keys.
const TABLES = ["warranty_evidence", "warranty_tickets", "care_direct_reports", "service_centers", "resolution_records", "care_claims", "care_purchases", "care_login_attempts", "care_sessions", "care_members",
  "ai_assistance_jobs", "ai_assistance_messages", "ai_assistance_sessions", "ai_assistance_limits", "catalog_products", "catalog_settings"];
const uniqueKeys = {
  "warranty_tickets.claim_key": "warranty_tickets_claim", "warranty_evidence.storage_path": "warranty_evidence_path",
  "care_members.username": "care_members_username", "care_purchases.purchase_reference": "care_purchases_reference", "care_claims.reference": "care_claims_reference",
};
function toMysqlError(error) {
  const column = /^UNIQUE constraint failed: (\S+)/.exec(error.message)?.[1];
  return column ? Object.assign(new Error("Duplicate entry"), { errno: 1062, sqlMessage: `Duplicate entry for key '${uniqueKeys[column] ?? "PRIMARY"}'` }) : error;
}

let database = new DatabaseSync(":memory:");
let queue = Promise.resolve();
// SQLite has one connection here, so a transaction holds the database until it ends.
async function hold() {
  const previous = queue;
  let release;
  queue = new Promise((resolve) => { release = resolve; });
  await previous;
  return release;
}

function sqliteConnection() {
  let transaction = null;
  function run(sql, values = []) {
    faults.statements.push(sql);
    if (faults.sql?.(sql)) throw Object.assign(new Error("Connection lost"), { code: "PROTOCOL_CONNECTION_LOST", fatal: true });
    if (/GET_LOCK/.test(sql)) return [[{ locked: 1 }]];
    try {
      const statement = database.prepare(toSqlite(sql));
      return /^\s*SELECT/i.test(sql) ? [statement.all(...values)] : [{ affectedRows: Number(statement.run(...values).changes) }];
    } catch (error) { throw toMysqlError(error); }
  }
  async function query(options, values) {
    const release = transaction ? null : await hold();
    try { return run(typeof options === "string" ? options : options.sql, values); }
    finally { release?.(); }
  }
  function end(sql) {
    if (!transaction) return;
    database.exec(sql);
    transaction();
    transaction = null;
  }
  return {
    query, execute: query, release() {}, destroy: () => end("ROLLBACK"),
    async beginTransaction() { transaction = await hold(); database.exec("BEGIN"); },
    async commit() {
      const fault = faults.commit;
      end(fault === "before" ? "ROLLBACK" : "COMMIT");
      if (fault) throw Object.assign(new Error("Connection lost"), { code: "PROTOCOL_CONNECTION_LOST", fatal: true });
    },
  };
}

async function mariaDbPool(options) {
  const { createPool: create } = await import("mysql2/promise");
  return create(options);
}

export function createPool(options) {
  if (!real) return { pool: { on() {} }, getConnection: async () => sqliteConnection(), end: async () => {} };
  const pool = mariaDbPool(options);
  return {
    pool: { on: (event, listener) => { void pool.then((ready) => ready.pool.on(event, listener)); } },
    async getConnection() {
      const connection = await (await pool).getConnection();
      const commit = connection.commit.bind(connection);
      const execute = connection.execute.bind(connection);
      connection.execute = async (options, values) => {
        faults.statements.push(options.sql);
        if (faults.sql?.(options.sql)) throw Object.assign(new Error("Connection lost"), { code: "PROTOCOL_CONNECTION_LOST", fatal: true });
        return execute(options, values);
      };
      connection.commit = async () => {
        if (faults.commit !== "before") await commit();
        if (faults.commit) throw Object.assign(new Error("Connection lost"), { code: "PROTOCOL_CONNECTION_LOST", fatal: true });
      };
      return connection;
    },
    end: async () => (await pool).end(),
  };
}

const settings = {
  GASCOMP_DATA_SERVICE: "mysql",
  GASCOMP_MYSQL_DATABASE: real ?? "stores_test",
  GASCOMP_MYSQL_USER: process.env.GASCOMP_MYSQL_TEST_USER ?? "test",
  GASCOMP_MYSQL_PASSWORD: process.env.GASCOMP_MYSQL_TEST_PASSWORD ?? "test",
  GASCOMP_MYSQL_HOST: process.env.GASCOMP_MYSQL_TEST_HOST ?? "127.0.0.1",
  GASCOMP_MYSQL_PORT: process.env.GASCOMP_MYSQL_TEST_PORT ?? "3306",
};
async function administer(sql) {
  const { createConnection } = await import("mysql2/promise");
  const connection = await createConnection({ host: settings.GASCOMP_MYSQL_HOST, port: Number(settings.GASCOMP_MYSQL_PORT), user: settings.GASCOMP_MYSQL_USER, password: settings.GASCOMP_MYSQL_PASSWORD });
  try { await connection.query(sql); } finally { await connection.end(); }
}
if (real) await administer(`CREATE DATABASE ${real}`);
export const filesRoot = await mkdtemp(path.join(tmpdir(), "gascomp-files-"));

export async function resetDatabase() {
  Object.assign(faults, { commit: null, sql: null, statements: [] });
  Object.assign(process.env, settings, { GASCOMP_FILES_DIR: filesRoot });
  await rm(filesRoot, { recursive: true, force: true });
  if (!real) {
    await globalThis.gascompMysql?.pool?.end();
    if (globalThis.gascompMysql) Object.assign(globalThis.gascompMysql, { pool: undefined, ready: undefined });
    database = new DatabaseSync(":memory:");
    return;
  }
  const { mysqlRun } = await import("./server.ts");
  await mysqlRun(async (db) => {
    for (const table of TABLES) await db.write(`DELETE FROM ${table}`);
    await db.write("UPDATE ai_assistance_runtime SET paused = 1, knowledge_ready = 0, snapshot = NULL, snapshot_version = NULL, templates = '[]', worker_ready = 0, worker_version = NULL, heartbeat_at = NULL");
  });
  faults.statements = [];
}

export async function closeDatabase() {
  await globalThis.gascompMysql?.pool?.end();
  if (real) await administer(`DROP DATABASE ${real}`);
  await rm(filesRoot, { recursive: true, force: true });
}

export async function storedFiles() {
  const entries = await readdir(filesRoot, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries.filter((entry) => entry.isFile()).map((entry) => path.relative(filesRoot, path.join(entry.parentPath, entry.name))).sort();
}
