import "server-only";
import { fromSqlTime, mysqlRun, mysqlTransaction, toSqlTime } from "@/shared/integrations/mysql/server";
import type { ResolutionInput, ResolutionRecord } from "../model/types";

const INPUT_COLUMNS = ["customer_name", "whatsapp", "order_number", "store", "product_name", "sku", "problem", "resolution"];
const inputValues = (input: ResolutionInput) => [input.customerName, input.whatsapp, input.orderNumber, input.store, input.productName, input.sku, input.problem, input.resolution];

function fromRow(row: Record<string, unknown>): ResolutionRecord {
  return {
    id: String(row.id), version: Number(row.version), createdAt: fromSqlTime(row.created_at), updatedAt: fromSqlTime(row.updated_at),
    customerName: String(row.customer_name), whatsapp: String(row.whatsapp), orderNumber: String(row.order_number), store: String(row.store),
    productName: String(row.product_name), sku: String(row.sku), problem: String(row.problem), resolution: row.resolution as ResolutionRecord["resolution"],
  };
}

export async function readMysqlRecord(id: string): Promise<ResolutionRecord | null> {
  const [row] = await mysqlRun((db) => db.rows("SELECT * FROM resolution_records WHERE id = ?", [id]));
  return row ? fromRow(row) : null;
}

export async function listMysqlRecords(bounds?: { start: string; end: string }): Promise<ResolutionRecord[]> {
  const rows = await mysqlRun((db) => bounds
    ? db.rows("SELECT * FROM resolution_records WHERE created_at >= ? AND created_at < ?", [toSqlTime(bounds.start), toSqlTime(bounds.end)])
    : db.rows("SELECT * FROM resolution_records"));
  return rows.map(fromRow);
}

// Throws on a duplicate ID or a lost answer. The caller then reads the record to see what was stored.
export async function insertMysqlRecord(record: ResolutionRecord) {
  await mysqlRun((db) => db.write(`INSERT INTO resolution_records (id, version, created_at, updated_at, ${INPUT_COLUMNS.join(", ")}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [record.id, record.version, toSqlTime(record.createdAt), toSqlTime(record.updatedAt), ...inputValues(record)]));
}

// Returns the changed record, or null when the stored version is no longer the expected one.
export function updateMysqlRecord(id: string, expectedVersion: number, input: ResolutionInput, updatedAt: string): Promise<ResolutionRecord | null> {
  return mysqlTransaction(async (db) => {
    const read = async () => (await db.rows("SELECT * FROM resolution_records WHERE id = ? FOR UPDATE", [id]))[0];
    const stored = await read();
    if (!stored || Number(stored.version) !== expectedVersion) return null;
    await db.write(`UPDATE resolution_records SET ${INPUT_COLUMNS.map((column) => `${column} = ?`).join(", ")}, version = ?, updated_at = ? WHERE id = ?`,
      [...inputValues(input), expectedVersion + 1, toSqlTime(updatedAt), id]);
    return fromRow(await read());
  });
}

export async function deleteMysqlRecord(id: string) {
  await mysqlRun((db) => db.write("DELETE FROM resolution_records WHERE id = ?", [id]));
}
