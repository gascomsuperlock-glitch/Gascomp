import "server-only";
import { createPool, type Pool, type PoolConnection, type ResultSetHeader, type RowDataPacket } from "mysql2/promise";
import { isMysqlService } from "@/shared/lib/data-service";
import { MYSQL_MIGRATIONS } from "./schema";

const QUERY_TIMEOUT_MS = 15_000;
type SqlValue = string | number | null;
type State = { pool?: Pool; ready?: Promise<void> };
// Development reloads modules; one pool per process keeps the connection count bounded.
const state = ((globalThis as { gascompMysql?: State }).gascompMysql ??= {});

function config() {
  const read = (name: string) => process.env[`GASCOMP_MYSQL_${name}`]?.trim() ?? "";
  const database = read("DATABASE");
  const user = read("USER");
  const password = process.env.GASCOMP_MYSQL_PASSWORD ?? "";
  if (!database || !user || !password) return null;
  // 127.0.0.1, not localhost: Hostinger can resolve localhost to IPv6, which database users may lack.
  return { host: read("HOST") || "127.0.0.1", port: Number(read("PORT")) || 3306, database, user, password };
}

export function isMysqlConfigured() {
  return isMysqlService() && config() !== null;
}

function getPool() {
  if (state.pool) return state.pool;
  const settings = config();
  if (!isMysqlService() || !settings) throw new Error("MySQL is not configured.");
  const pool = createPool({
    ...settings, charset: "utf8mb4", connectionLimit: 5, maxIdle: 2, idleTimeout: 20_000, queueLimit: 50,
    connectTimeout: 10_000, enableKeepAlive: true, dateStrings: true, multipleStatements: false,
  });
  // The hosting default may be non-strict, which silently truncates values instead of failing.
  pool.pool.on("connection", (connection) => {
    connection.query("SET SESSION sql_mode = 'STRICT_ALL_TABLES,NO_ZERO_DATE,NO_ZERO_IN_DATE,NO_ENGINE_SUBSTITUTION', time_zone = '+00:00', innodb_lock_wait_timeout = 10", (error) => {
      if (error) connection.destroy();
    });
  });
  return state.pool = pool;
}

async function applySchema(pool: Pool) {
  const connection = await pool.getConnection();
  // Lock names are shared by the whole server, so include this database's name.
  const lock = `${config()?.database}:schema`.slice(-64);
  try {
    const [locked] = await connection.query<RowDataPacket[]>("SELECT GET_LOCK(?, 30) AS locked", [lock]);
    if (Number(locked[0]?.locked) !== 1) throw new Error("The database schema is being updated.");
    await connection.query("CREATE TABLE IF NOT EXISTS gascomp_migrations (id VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY, applied_at DATETIME(3) NOT NULL) ENGINE=InnoDB");
    const [applied] = await connection.query<RowDataPacket[]>("SELECT id FROM gascomp_migrations");
    const done = new Set(applied.map((row) => String(row.id)));
    for (const migration of MYSQL_MIGRATIONS) {
      if (done.has(migration.id)) continue;
      for (const statement of migration.statements) await connection.query(statement);
      await connection.query("INSERT INTO gascomp_migrations (id, applied_at) VALUES (?, ?)", [migration.id, toSqlTime(new Date().toISOString())]);
    }
  } finally {
    // Closing the connection also releases the lock.
    connection.destroy();
  }
}

async function connect() {
  const pool = getPool();
  state.ready ??= applySchema(pool);
  try { await state.ready; } catch (error) { state.ready = undefined; throw error; }
  return pool.getConnection();
}

function release(connection: PoolConnection, error?: unknown) {
  const failure = error as { fatal?: boolean; code?: string } | undefined;
  // A timed-out query may still be running; never hand that connection to another request.
  if (failure?.fatal || failure?.code === "PROTOCOL_SEQUENCE_TIMEOUT") connection.destroy();
  else connection.release();
}

export type MysqlRunner = {
  rows(sql: string, values?: SqlValue[]): Promise<RowDataPacket[]>;
  write(sql: string, values?: SqlValue[]): Promise<number>;
};

function runner(connection: PoolConnection): MysqlRunner {
  return {
    async rows(sql, values = []) {
      const [rows] = await connection.execute<RowDataPacket[]>({ sql, timeout: QUERY_TIMEOUT_MS }, values);
      return rows;
    },
    async write(sql, values = []) {
      const [result] = await connection.execute<ResultSetHeader>({ sql, timeout: QUERY_TIMEOUT_MS }, values);
      return result.affectedRows;
    },
  };
}

export async function mysqlRun<T>(work: (db: MysqlRunner) => Promise<T>): Promise<T> {
  const connection = await connect();
  try {
    const result = await work(runner(connection));
    release(connection);
    return result;
  } catch (error) {
    release(connection, error);
    throw error;
  }
}

export async function mysqlTransaction<T>(work: (db: MysqlRunner) => Promise<T>): Promise<T> {
  const connection = await connect();
  try {
    await connection.beginTransaction();
    const result = await work(runner(connection));
    await connection.commit();
    connection.release();
    return result;
  } catch (error) {
    // Closing the connection rolls back, even when the failure left it unusable.
    connection.destroy();
    throw error;
  }
}

export function isDuplicateKey(error: unknown, key: string) {
  const failure = error as { errno?: number; sqlMessage?: string } | null;
  return failure?.errno === 1062 && String(failure.sqlMessage).includes(key);
}

// DATETIME has no zone. Every stored time is UTC.
export const toSqlTime = (iso: string) => new Date(iso).toISOString().replace("T", " ").slice(0, -1);
export const fromSqlTime = (value: unknown) => new Date(`${String(value).replace(" ", "T")}Z`).toISOString();
