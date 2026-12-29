import "server-only";
import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { createAdminSupabaseClient } from "@/shared/integrations/supabase/server";
import { isMysqlService } from "@/shared/lib/data-service";
import { isResolutionRecord, sameResolutionInput } from "../model/input";
import { RESOLUTION_ID_PATTERN } from "../model/types";
import type { ResolutionInput, ResolutionRecord } from "../model/types";
import { deleteMysqlRecord, insertMysqlRecord, listMysqlRecords, readMysqlRecord, updateMysqlRecord } from "./mysql-record-store";

export class ResolutionConflict extends Error {}
export type ResolutionUpdateResult =
  | { status: "updated"; record: ResolutionRecord }
  | { status: "conflict"; record: ResolutionRecord }
  | { status: "missing" };

const TABLE = "resolution_records";
const PAGE_SIZE = 500;
const REQUEST_TIMEOUT_MS = 15_000;
const directory = () => path.join(process.cwd(), ".data", "resolution-records");
const validId = (id: string) => RESOLUTION_ID_PATTERN.test(id);

function client() {
  const boundedFetch: typeof fetch = (input, init) => {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const prior = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    return fetch(input, { ...init, signal: prior ? AbortSignal.any([prior, timeout]) : timeout });
  };
  const result = createAdminSupabaseClient(boundedFetch);
  if (!result && process.env.NODE_ENV === "production") throw new Error("Resolution storage is not configured.");
  return result;
}
type Database = NonNullable<ReturnType<typeof client>>;

function inputColumns(input: ResolutionInput) {
  return {
    customer_name: input.customerName, whatsapp: input.whatsapp, order_number: input.orderNumber,
    store: input.store, product_name: input.productName, sku: input.sku, problem: input.problem, resolution: input.resolution,
  };
}

function fromRow(row: Record<string, unknown>): ResolutionRecord {
  return {
    id: row.id as string, version: Number(row.version),
    createdAt: new Date(row.created_at as string).toISOString(), updatedAt: new Date(row.updated_at as string).toISOString(),
    customerName: row.customer_name as string, whatsapp: row.whatsapp as string, orderNumber: row.order_number as string,
    store: row.store as string, productName: row.product_name as string, sku: row.sku as string,
    problem: row.problem as string, resolution: row.resolution as ResolutionRecord["resolution"],
  };
}

const byCreatedDesc = (a: ResolutionRecord, b: ResolutionRecord) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
const byCreatedAsc = (a: ResolutionRecord, b: ResolutionRecord) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

// Serialize local mutations per id so a delayed update cannot revive a deleted record.
const mutations = new Map<string, Promise<unknown>>();
async function mutateLocal<T>(id: string, action: () => Promise<T>): Promise<T> {
  const previous = mutations.get(id) ?? Promise.resolve();
  const current = previous.catch(() => {}).then(action);
  mutations.set(id, current);
  try { return await current; }
  finally { if (mutations.get(id) === current) mutations.delete(id); }
}

async function readLocal(id: string): Promise<ResolutionRecord | null> {
  if (!validId(id)) return null;
  try {
    const parsed: unknown = JSON.parse(await readFile(path.join(directory(), `${id}.json`), "utf8"));
    return isResolutionRecord(parsed) ? parsed : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function readRemote(db: Database, id: string): Promise<ResolutionRecord | null> {
  const { data, error } = await db.from(TABLE).select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? fromRow(data as Record<string, unknown>) : null;
}

async function listRemote(db: Database, bounds?: { start: string; end: string }) {
  const records: ResolutionRecord[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    let query = db.from(TABLE).select("*");
    if (bounds) query = query.gte("created_at", bounds.start).lt("created_at", bounds.end);
    const { data, error } = await query.order("created_at", { ascending: Boolean(bounds) }).order("id").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    records.push(...data.map((row) => fromRow(row as Record<string, unknown>)));
    if (data.length < PAGE_SIZE) break;
  }
  return records;
}

async function listLocal(): Promise<ResolutionRecord[]> {
  await mkdir(directory(), { recursive: true, mode: 0o700 });
  const names = (await readdir(directory())).filter((name) => name.endsWith(".json") && validId(name.slice(0, -5)));
  const records = await Promise.all(names.map((name) => readLocal(name.slice(0, -5))));
  return records.filter((record): record is ResolutionRecord => record !== null);
}

export async function listResolutionRecords(): Promise<ResolutionRecord[]> {
  if (isMysqlService()) return (await listMysqlRecords()).sort(byCreatedDesc);
  const db = client();
  return (db ? await listRemote(db) : await listLocal()).sort(byCreatedDesc);
}

export async function listResolutionRecordsForRange(bounds: { start: string; end: string }): Promise<ResolutionRecord[]> {
  if (isMysqlService()) return (await listMysqlRecords(bounds)).sort(byCreatedAsc);
  const db = client();
  if (db) return (await listRemote(db, bounds)).sort(byCreatedAsc);
  const start = Date.parse(bounds.start);
  const end = Date.parse(bounds.end);
  return (await listLocal()).filter((record) => {
    const created = Date.parse(record.createdAt);
    return created >= start && created < end;
  }).sort(byCreatedAsc);
}

export async function createResolutionRecord(id: string, input: ResolutionInput): Promise<{ record: ResolutionRecord; created: boolean }> {
  if (!validId(id)) throw new Error("Invalid Resolution record ID.");
  const now = new Date().toISOString();
  const record: ResolutionRecord = { ...input, id, version: 1, createdAt: now, updatedAt: now };
  const accept = (existing: ResolutionRecord | null, cause?: unknown) => {
    if (!existing) throw cause ?? new Error("Resolution record could not be created.");
    if (!sameResolutionInput(existing, input)) throw new ResolutionConflict("This record ID was already used for different details.");
    return { record: existing, created: false };
  };
  if (isMysqlService()) {
    try { await insertMysqlRecord(record); return { record, created: true }; }
    catch (failure) {
      // A duplicate key or lost response may mean this very request already committed.
      let existing: ResolutionRecord | null;
      try { existing = await readMysqlRecord(id); } catch { throw failure; }
      return accept(existing, failure);
    }
  }
  const db = client();
  if (db) {
    let failure: unknown;
    try {
      const { error } = await db.from(TABLE).insert({ id, version: 1, created_at: now, updated_at: now, ...inputColumns(input) });
      if (!error) return { record, created: true };
      failure = error;
    } catch (error) { failure = error; }
    // A duplicate key or lost response may mean this very request already committed.
    let existing: ResolutionRecord | null;
    try { existing = await readRemote(db, id); } catch { throw failure; }
    return accept(existing, failure);
  }
  return mutateLocal(id, async () => {
    await mkdir(directory(), { recursive: true, mode: 0o700 });
    const temporary = path.join(directory(), `${id}.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify(record), { flag: "wx", mode: 0o600 });
      await link(temporary, path.join(directory(), `${id}.json`));
      return { record, created: true };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return accept(await readLocal(id));
      throw error;
    } finally { await unlink(temporary).catch(() => {}); }
  });
}

export async function updateResolutionRecord(id: string, expectedVersion: number, input: ResolutionInput): Promise<ResolutionUpdateResult> {
  if (!validId(id)) return { status: "missing" };
  const now = new Date().toISOString();
  const classify = (existing: ResolutionRecord | null): ResolutionUpdateResult => {
    if (!existing) return { status: "missing" };
    // The write may have committed before its response was lost.
    if (existing.version === expectedVersion + 1 && sameResolutionInput(existing, input)) return { status: "updated", record: existing };
    return { status: "conflict", record: existing };
  };
  if (isMysqlService()) {
    let failure: unknown;
    try {
      const record = await updateMysqlRecord(id, expectedVersion, input, now);
      if (record) return { status: "updated", record };
    } catch (error) { failure = error; }
    let result: ResolutionUpdateResult;
    try { result = classify(await readMysqlRecord(id)); } catch (error) { throw failure ?? error; }
    if (failure && result.status !== "updated") throw failure;
    return result;
  }
  const db = client();
  if (db) {
    let failure: unknown;
    try {
      const { data, error } = await db.from(TABLE)
        .update({ ...inputColumns(input), version: expectedVersion + 1, updated_at: now })
        .eq("id", id).eq("version", expectedVersion).select("*").maybeSingle();
      if (error) failure = error;
      else if (data) return { status: "updated", record: fromRow(data as Record<string, unknown>) };
    } catch (error) { failure = error; }
    let result: ResolutionUpdateResult;
    try { result = classify(await readRemote(db, id)); } catch { throw failure ?? new Error("Resolution record could not be updated."); }
    if (failure && result.status !== "updated") throw failure;
    return result;
  }
  return mutateLocal(id, async () => {
    const existing = await readLocal(id);
    if (!existing || existing.version !== expectedVersion) return classify(existing);
    const next: ResolutionRecord = { ...input, id, version: expectedVersion + 1, createdAt: existing.createdAt, updatedAt: now };
    const temporary = path.join(directory(), `${id}.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify(next), { flag: "wx", mode: 0o600 });
      await rename(temporary, path.join(directory(), `${id}.json`));
    } finally { await unlink(temporary).catch(() => {}); }
    return { status: "updated", record: next };
  });
}

export async function deleteResolutionRecord(id: string): Promise<void> {
  if (!validId(id)) return;
  if (isMysqlService()) return deleteMysqlRecord(id);
  const db = client();
  if (db) {
    const { error } = await db.from(TABLE).delete().eq("id", id);
    if (error) throw error;
    return;
  }
  return mutateLocal(id, async () => {
    try { await unlink(path.join(directory(), `${id}.json`)); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  });
}
