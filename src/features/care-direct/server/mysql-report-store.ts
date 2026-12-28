import "server-only";
import { mysqlRun, mysqlTransaction, toSqlTime } from "@/shared/integrations/mysql/server";
import { readPrivateFile, removePrivateFiles, writePrivateFile } from "@/shared/storage/private-files";
import type { StoredReport } from "./report-store";

// MariaDB can label a validated text column as JSON, which the driver then parses itself.
const parse = (value: unknown) => (typeof value === "string" ? JSON.parse(value) : value) as StoredReport;

export async function readMysqlReport(id: string): Promise<StoredReport | null> {
  const [row] = await mysqlRun((db) => db.rows("SELECT record FROM care_direct_reports WHERE id = ?", [id]));
  return row ? parse(row.record) : null;
}

// Returns the stored report: this one, or the one that another request saved first under the same ID.
export async function insertMysqlReport(record: StoredReport, video: Blob): Promise<StoredReport> {
  let failure: unknown;
  try {
    await writePrivateFile(record.storagePath, video);
    // In a transaction, an insert that finishes after its timeout is never committed without its video.
    await mysqlTransaction((db) => db.write("INSERT INTO care_direct_reports (id, created_at, record) VALUES (?, ?, ?)", [record.id, toSqlTime(record.createdAt), JSON.stringify(record)]));
    return record;
  } catch (error) { failure = error; }
  // Reconcile uncertain inserts before deleting their video. The lock waits for a commit still in
  // progress. If this read fails, the video is kept.
  const [row] = await mysqlRun((db) => db.rows("SELECT record FROM care_direct_reports WHERE id = ? FOR UPDATE", [record.id]));
  const winner = row ? parse(row.record) : null;
  if (winner?.storagePath !== record.storagePath) await removePrivateFiles([record.storagePath]);
  if (winner) return winner;
  throw failure;
}

export async function listMysqlReports(): Promise<StoredReport[]> {
  const rows = await mysqlRun((db) => db.rows("SELECT record FROM care_direct_reports ORDER BY created_at DESC, id"));
  return rows.map((row) => parse(row.record));
}

export async function updateMysqlReport(id: string, change: (record: StoredReport) => StoredReport): Promise<StoredReport | null> {
  return mysqlTransaction(async (db) => {
    const [row] = await db.rows("SELECT record FROM care_direct_reports WHERE id = ? FOR UPDATE", [id]);
    if (!row) return null;
    const next = change(parse(row.record));
    await db.write("UPDATE care_direct_reports SET record = ? WHERE id = ?", [JSON.stringify(next), id]);
    return next;
  });
}

export async function deleteMysqlReport(id: string) {
  await mysqlTransaction(async (db) => {
    const [row] = await db.rows("SELECT record FROM care_direct_reports WHERE id = ? FOR UPDATE", [id]);
    if (!row) return;
    // Keep the record as a retry handle until its video is gone.
    await removePrivateFiles([parse(row.record).storagePath]);
    await db.write("DELETE FROM care_direct_reports WHERE id = ?", [id]);
  });
}

export const readMysqlVideo = (record: StoredReport, range: { start: number; end: number } | null, signal: AbortSignal) =>
  readPrivateFile(record.storagePath, record.video.size, range, signal);
