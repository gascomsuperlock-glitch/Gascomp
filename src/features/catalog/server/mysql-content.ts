import "server-only";
import snapshot from "@/features/catalog/data/catalog-snapshot.json" with { type: "json" };
import { applyContentChanges, isContentChanges, type ContentSaveInput } from "@/features/catalog/model/content-changes";
import { assertContent } from "@/features/catalog/model/content-rules";
import { productFiles, toStoredProduct } from "@/features/catalog/model/stored-product";
import type { Product, SiteContent } from "@/features/catalog/model/types";
import { mysqlRun, mysqlTransaction, toSqlTime, type MysqlRunner } from "@/shared/integrations/mysql/server";
import { listPrivateFiles, privateFileInfo, readPrivateBytes, removePrivateFiles, touchPrivateFiles, writePrivateFile } from "@/shared/storage/private-files";

const FRESH_MS = 10_000;
const STALE_AFTER_MS = 1_000;
const SWEEP_EVERY_MS = 60 * 60_000;
const UNUSED_KEPT_MS = 24 * 60 * 60_000;
// Outside the folder that is served publicly: it also contains drafts.
const LAST_SAVED = "catalog-backup/content.json";
const fileKey = (path: string) => `catalog/${path}`;
const now = () => toSqlTime(new Date().toISOString());
const parse = (value: unknown) => (typeof value === "string" ? JSON.parse(value) : value) as Product;
const logFailure = (operation: string, error: unknown) => console.error(`Catalog ${operation} failed`, { code: (error as { code?: string } | null)?.code, message: error instanceof Error ? error.message : undefined });

type Stored = { content: SiteContent; positions: Map<string, number> };

async function readStored(db: MysqlRunner): Promise<Stored | null> {
  const [settings] = await db.rows("SELECT whatsapp_number, support_hours FROM catalog_settings WHERE singleton = 1");
  if (!settings) return null;
  const rows = await db.rows("SELECT id, position, record FROM catalog_products ORDER BY position, id");
  return {
    content: { whatsappNumber: String(settings.whatsapp_number), supportHours: String(settings.support_hours), products: rows.map((row) => parse(row.record)) },
    positions: new Map(rows.map((row) => [String(row.id), Number(row.position)])),
  };
}

async function writeProduct(db: MysqlRunner, product: Product, position: number, isNew: boolean) {
  const record = JSON.stringify(product);
  if (isNew) await db.write("INSERT INTO catalog_products (id, position, record, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", [product.id, position, record, now(), now()]);
  else await db.write("UPDATE catalog_products SET record = ?, updated_at = ? WHERE id = ?", [record, now(), product.id]);
}

async function lastSavedContent(): Promise<SiteContent | null> {
  try {
    const bytes = await readPrivateBytes(LAST_SAVED);
    if (!bytes) return null;
    const content = JSON.parse(bytes.toString("utf8")) as SiteContent;
    assertContent(content);
    return content;
  } catch (error) { logFailure("backup read", error); return null; }
}

// The catalog as it was saved last, or the one bundled with this version of the site.
const fallbackContent = async () => await lastSavedContent() ?? snapshot as SiteContent;

// All catalog writes hold this lock, so a save always builds on the newest catalog.
async function lockCatalog(db: MysqlRunner) {
  const [lock] = await db.rows("SELECT name FROM app_locks WHERE name = 'catalog' FOR UPDATE");
  if (!lock) throw new Error("The catalog lock is missing.");
}

async function storedOrSeeded(db: MysqlRunner): Promise<Stored> {
  const stored = await readStored(db);
  if (stored) return stored;
  const content = await fallbackContent();
  for (const [position, product] of content.products.entries()) await writeProduct(db, toStoredProduct(product), position, true);
  await db.write("INSERT INTO catalog_settings (singleton, whatsapp_number, support_hours, updated_at) VALUES (1, ?, ?, ?)", [content.whatsappNumber, content.supportHours, now()]);
  console.info("Catalog copied into MySQL", { products: content.products.length });
  const seeded = await readStored(db);
  if (!seeded) throw new Error("The catalog could not be copied into MySQL.");
  return seeded;
}

export async function readMysqlContent(): Promise<SiteContent> {
  const stored = await mysqlRun(readStored);
  if (stored) return stored.content;
  return mysqlTransaction(async (db) => {
    await lockCatalog(db);
    return (await storedOrSeeded(db)).content;
  });
}

let shown: { content: SiteContent; until: number } | null = null;
let loading: Promise<SiteContent> | null = null;
let version = 0;

const publicOnly = (content: SiteContent): SiteContent => ({ ...content, products: content.products.filter((product) => product.published || (product.archived && product.everPublished)) });

function show(content: SiteContent) {
  const visible = publicOnly(content);
  shown = { content: visible, until: Date.now() + FRESH_MS };
  return visible;
}

async function refresh(): Promise<SiteContent> {
  const started = version;
  let content: SiteContent;
  try {
    // Visitors never write: until an administrator opens the panel, the saved catalog is shown.
    content = (await mysqlRun(readStored))?.content ?? await fallbackContent();
  } catch (error) {
    logFailure("load", error);
    if (shown) { shown.until = Date.now() + FRESH_MS; return shown.content; }
    content = await fallbackContent();
  }
  // A save finished meanwhile; its result is newer than what was read here.
  return started !== version && shown ? shown.content : show(content);
}

// Every page needs the catalog, so it is read at most once per few seconds. During a database outage
// visitors keep seeing the last known catalog without waiting for the connection to time out.
export async function loadMysqlPublicContent(): Promise<SiteContent> {
  if (shown && shown.until > Date.now()) return shown.content;
  loading ??= refresh().finally(() => { loading = null; });
  if (!shown) return loading;
  const previous = shown.content;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waited = new Promise<SiteContent>((resolve) => { timer = setTimeout(() => resolve(previous), STALE_AFTER_MS); });
  try { return await Promise.race([loading, waited]); } finally { clearTimeout(timer); }
}

export class CatalogSaveError extends Error {
  uploadsMissing: boolean;
  constructor(message: string, uploadsMissing = false) { super(message); this.uploadsMissing = uploadsMissing; }
}

let saves = 0;
let newest = 0;

export async function saveMysqlContent(requested: ContentSaveInput): Promise<SiteContent> {
  const changes = isContentChanges(requested) ? requested : null;
  if (!changes) assertContent(requested as SiteContent);
  let revision = 0;
  const content = await mysqlTransaction(async (db) => {
    await lockCatalog(db);
    revision = ++saves; // The lock is held until the commit, so this is also the order of the commits.
    const { content: current, positions } = await storedOrSeeded(db);
    const wanted = changes ? applyContentChanges(current, changes) : requested as SiteContent;
    const existing = new Map(current.products.map((product) => [product.id, product]));
    if (wanted.products.some((product) => product.images?.some((image) => image.dataUrl))) throw new CatalogSaveError("A product photo was not uploaded. Select Save again.");
    const products = wanted.products.map((product) => {
      const before = existing.get(product.id);
      // A printed QR code keeps working: its address never changes and its product is never deleted.
      return toStoredProduct(before?.everPublished ? { ...product, slug: before.slug, everPublished: true } : product);
    });
    const kept = new Set(products.map(({ id }) => id));
    for (const product of current.products) if (!kept.has(product.id) && product.everPublished) products.push({ ...product, published: false, archived: true });
    const next: SiteContent = { whatsappNumber: String(wanted.whatsappNumber).slice(0, 30), supportHours: String(wanted.supportHours).slice(0, 160), products };
    try { assertContent(next); } catch (error) { throw new CatalogSaveError(error instanceof Error ? error.message : "Content data is invalid."); }

    const changed = products.filter((product) => JSON.stringify(product) !== JSON.stringify(existing.get(product.id)));
    for (const product of changed) {
      const before = new Set(existing.has(product.id) ? productFiles(existing.get(product.id)!) : []);
      for (const path of productFiles(product)) {
        if (!before.has(path) && !await privateFileInfo(fileKey(path))) throw new CatalogSaveError(`A photo or video of ${product.sku} is no longer stored. Select Save again. If that does not help, upload it again.`, true);
      }
    }
    let position = Math.max(-1, ...positions.values());
    for (const product of changed) await writeProduct(db, product, positions.get(product.id) ?? ++position, !existing.has(product.id));
    const stored = new Set(products.map(({ id }) => id));
    for (const product of current.products) if (!stored.has(product.id)) await db.write("DELETE FROM catalog_products WHERE id = ?", [product.id]);
    if (next.whatsappNumber !== current.whatsappNumber || next.supportHours !== current.supportHours) {
      await db.write("UPDATE catalog_settings SET whatsapp_number = ?, support_hours = ?, updated_at = ? WHERE singleton = 1", [next.whatsappNumber, next.supportHours, now()]);
    }
    const used = new Set(products.flatMap(productFiles));
    // Open pages may still show a replaced file, so it is kept for a day from now. Done before the
    // commit, because afterwards an interrupted save would no longer know what it replaced.
    const dropped = current.products.flatMap(productFiles).filter((path) => !used.has(path));
    await touchPrivateFiles(dropped.map(fileKey)).catch((error) => logFailure("media update", error));
    return next;
  });
  if (revision > newest) {
    newest = revision;
    version++;
    show(content);
  }
  await afterSave(content, revision);
  return content;
}

// Backups are written one at a time, and only for the newest save, so an older one never comes last.
let backups: Promise<void> = Promise.resolve();
function backUp(content: SiteContent, revision: number) {
  const written = backups.then(async () => { if (revision === newest) await writePrivateFile(LAST_SAVED, new Blob([JSON.stringify(content)])); });
  backups = written.catch(() => {});
  return written;
}

let lastSweep = 0;
async function afterSave(content: SiteContent, revision: number) {
  try {
    await backUp(content, revision);
    if (Date.now() - lastSweep < SWEEP_EVERY_MS) return;
    lastSweep = Date.now();
    await removeUnusedFiles();
  } catch (error) { logFailure("cleanup", error); }
}

export async function removeUnusedFiles() {
  await mysqlTransaction(async (db) => {
    await lockCatalog(db);
    const stored = await readStored(db);
    if (!stored) return;
    const used = new Set(stored.content.products.flatMap(productFiles).map(fileKey));
    const unused = (await listPrivateFiles("catalog")).filter(({ key, changedAt }) => !used.has(key) && changedAt < Date.now() - UNUSED_KEPT_MS);
    await removePrivateFiles(unused.map(({ key }) => key));
  });
}
