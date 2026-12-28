// Public WordPress export: reads the public REST endpoints with a pause between requests,
// normalizes every record and writes `snapshot.json`.

import { join } from "node:path";
import type { Category, SiteRecord, Snapshot } from "../core/types";
import { atomicWrite, createPrivateDir, decodeUtf8 } from "../lib/io";
import { normalizeRecord, postCategory, SOURCE_ORIGIN } from "./content";
import { readLimited, type Transport } from "./http";

/** Pause before every request except the first, to stay gentle with the live source. */
const PAUSE_MS = 2000;

export type Sleep = (milliseconds: number) => Promise<unknown> | void;

type Get = (url: URL) => Promise<{ data: unknown; headers: Headers }>;

function paced(transport: Transport, sleep: Sleep): Get {
  let requested = false;
  return async (url) => {
    if (requested) await sleep(PAUSE_MS);
    requested = true;
    const response = await transport(url.href, { headers: { Accept: "application/json" }, timeoutMs: 30_000 });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
      await response.body?.cancel();
      throw new Error(`Public source rejected: ${response.status}`);
    }
    const bytes = await readLimited(response, 12_000_000, "Source response exceeds import limit");
    return { data: JSON.parse(decodeUtf8(bytes)) as unknown, headers: response.headers };
  };
}

function sourceUrl(path: string): URL {
  const url = URL.parse(path, SOURCE_ORIGIN);
  if (!url || url.protocol !== "https:" || url.hostname !== "gascompsuperlock.com" || url.port ||
    url.username || url.password || url.href.includes("#") || !url.pathname.startsWith("/wp-json/"))
    throw new Error("Invalid import source");
  return url;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

async function readCollection(path: string, get: Get): Promise<unknown[]> {
  const records: unknown[] = [];
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page++) {
    const url = sourceUrl(path);
    url.searchParams.set("per_page", "100");
    url.searchParams.set("page", String(page));
    const { data, headers } = await get(url);
    const header = headers.get("x-wp-totalpages") ?? "";
    if (!/^[0-9]+$/.test(header)) throw new Error("Missing pagination evidence");
    const pages = Number(header);
    if (pages > 20 || (page > 1 && pages !== totalPages))
      throw new Error("Pagination limit or source changed during export");
    totalPages = pages;
    if (!Array.isArray(data) || data.length > 100 || (pages === 0 && data.length > 0))
      throw new Error("Invalid public collection");
    records.push(...data);
  }
  return records;
}

const contentSource = (base: string, categories: boolean): string =>
  `/wp-json/wp/v2/${base}?_embed=wp:featuredmedia&_fields=id,link,slug,title,content,excerpt,date_gmt,modified_gmt,${categories ? "categories," : ""}_links,_embedded`;

/** Reads the public source and (with `write`) replaces `snapshot.json` atomically. */
export async function exportPublic(directory: string, write: boolean, transport: Transport, sleep: Sleep) {
  const get = paced(transport, sleep);
  const categories = new Map<number, Category>();
  for (const term of await readCollection("/wp-json/wp/v2/categories?_fields=id,name,slug,link,count", get)) {
    const category = postCategory(term);
    categories.set(category.id, category);
  }
  const { data: types } = await get(sourceUrl("/wp-json/wp/v2/types"));
  if (!isObject(types)) throw new Error("Invalid public object");
  const guide = Object.entries(types).find(([key, type]) =>
    key === "panduan" || (isObject(type) && type.slug === "panduan"));
  let guideSource = "absent";
  const sources: ["page" | "post" | "product" | "guide", string][] = [
    ["page", contentSource("pages", false)],
    ["post", contentSource("posts", true)],
    ["product", "/wp-json/wc/store/v1/products?catalog_visibility=visible"],
  ];
  if (guide) {
    const type = isObject(guide[1]) ? guide[1] : {};
    const base = type.rest_base;
    if (typeof base !== "string" || !/^[A-Za-z0-9_-]+$/.test(base)) throw new Error("Invalid guide REST base");
    guideSource = `/wp-json/wp/v2/${base}`;
    sources.push(["guide", contentSource(base, Array.isArray(type.taxonomies) && type.taxonomies.includes("category"))]);
  }
  const records: SiteRecord[] = [];
  const counts = { page: 0, post: 0, product: 0, guide: 0 };
  for (const [kind, path] of sources) {
    const source = await readCollection(path, get);
    counts[kind] = source.length;
    for (const item of source) records.push(normalizeRecord(item, kind, categories));
  }
  if (new Set(records.map((record) => record.path)).size !== records.length)
    throw new Error("Duplicate source permalink");
  const manifest: Snapshot = {
    version: 2,
    source: SOURCE_ORIGIN,
    exportedAt: new Date().toISOString(),
    approved: false,
    records,
  };
  const imageRejections: Record<string, number> = {};
  for (const record of records) {
    for (const [key, count] of Object.entries(record.removed)) {
      if (key.startsWith("image-host:")) imageRejections[key] = (imageRejections[key] ?? 0) + count;
    }
  }
  const ofKind = (kind: string) => records.filter((record) => record.kind === kind);
  const report = {
    guideSource,
    imageRejections,
    postsWithImages: ofKind("post").filter((record) => record.images.length > 0).length,
    productsWithPurchaseUrl: ofKind("product").filter((record) => record.purchaseUrl).length,
    purchasableProducts: ofKind("product").filter((record) => record.purchasable === true).length,
    counts,
    forms: records.reduce((sum, record) => sum + record.forms.length, 0),
    approved: false,
    written: write,
  };
  if (write) {
    createPrivateDir(directory);
    atomicWrite(join(directory, "snapshot.json"), JSON.stringify(manifest));
  }
  return report;
}
