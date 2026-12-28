// Loading, validation and indexing of a release, plus the build settings read from the environment.

import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { decodeUtf8 } from "../lib/io";
import { compareUtf8, sortedStrings } from "../lib/order";
import { resolveInternalLink } from "./links";
import type { CategoryEntry, ContentNode, Kind, Release, SiteRecord } from "./types";

export const MAX_BYTES = 40_000_000;
export const MAX_RECORDS = 6000;
export const SOURCE = "https://gascompsuperlock.com";
export const DEFAULT_ORIGIN = "https://gascompsuperlock.com";

export type Env = Readonly<Record<string, string | undefined>>;

export type BuildConfig = {
  /** False adds `noindex` everywhere. */
  indexable: boolean;
  /** Digits-only international number, if a valid one is configured. */
  whatsapp: string | null;
  /** Validated public origin without trailing slash. */
  origin: string;
};

export const defaultConfig = (): BuildConfig => ({ indexable: false, whatsapp: null, origin: DEFAULT_ORIGIN });

export function configFromEnv(env: Env = process.env): BuildConfig {
  return {
    indexable: env.GASCOMP_MAIN_SITE_INDEXABLE === "true",
    whatsapp: whatsappNumber(env.GASCOMP_MAIN_SITE_WHATSAPP ?? ""),
    origin: env.GASCOMP_MAIN_SITE_ORIGIN ? parseOrigin(env.GASCOMP_MAIN_SITE_ORIGIN) : DEFAULT_ORIGIN,
  };
}

/** Directory holding `release.json`, relative to the working directory by default. */
export const dataDirFromEnv = (env: Env = process.env): string =>
  env.GASCOMP_MAIN_SITE_DATA_DIR || ".data/main-site";

export const whatsappNumber = (raw: string): string | null =>
  /^\+?([1-9]\d{7,14})$/.exec(raw.trim())?.[1] ?? null;

/**
 * Validate a public origin: `https://host[:port]`, or `http://` for localhost and 127.0.0.1,
 * without credentials, path, query or fragment. Returns the normalized origin.
 */
export function parseOrigin(value: string): string {
  const match = /^(https?):\/\/([a-z0-9.-]+)(?::(\d*))?\/?$/i.exec(value.trim());
  const [, scheme, host, rawPort] = match?.map((part) => part?.toLowerCase()) ?? [];
  const port = (rawPort ?? "").replace(/^0+/, "");
  if (!scheme || !host || Number(port) > 65535 ||
    (scheme === "http" && host !== "127.0.0.1" && host !== "localhost"))
    throw new Error("Invalid main site origin");
  const standard = scheme === "https" ? "443" : "80";
  return `${scheme}://${host}${port && port !== standard ? `:${port}` : ""}`;
}

const KINDS: readonly unknown[] = ["page", "post", "product", "guide"] satisfies Kind[];

type Dict = Record<string, unknown>;
const isObject = (value: unknown): value is Dict =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isOptional = (value: unknown, type: "string" | "boolean"): boolean =>
  value === undefined || value === null || typeof value === type;

/** Slashed path without backslash, query, fragment, whitespace, control characters or dot segments. */
export const isPath = (value: unknown): value is string =>
  typeof value === "string" && /^\/(?:[^/]+\/)*$/.test(value) && !/[\\?#\s\p{Cc}]|%(?:[01][\da-f]|7f)/iu.test(value) &&
  !value.split("/").some((segment) => segment === "." || segment === "..");

export const isMediaPath = (value: unknown): value is string =>
  typeof value === "string" && /^\/main-media\/[a-f0-9]{64}\.webp$/.test(value);

function fail(message: string): never {
  throw new Error(message);
}

/** The renderer stops at this depth; deeper content would silently disappear from the page. */
export const MAX_NODE_DEPTH = 80;

function isNode(value: unknown, depth: number): value is ContentNode {
  return depth <= MAX_NODE_DEPTH && isObject(value) &&
    [value.text, value.tag, value.href, value.src, value.alt].every((v) => isOptional(v, "string")) &&
    (value.children === undefined || value.children === null || isNodes(value.children, depth + 1));
}
const isNodes = (value: unknown, depth = 0): boolean =>
  Array.isArray(value) && value.every((node) => isNode(node, depth));

const isForm = (value: unknown): boolean => isObject(value) && Array.isArray(value.fields) &&
  value.fields.every((field) => isObject(field) && typeof field.name === "string" &&
    typeof field.type === "string" && typeof field.required === "boolean");
const isCounts = (value: unknown): boolean => isObject(value) && Object.values(value).every(Number.isFinite);

function validateRecord(r: unknown): SiteRecord {
  if (!isObject(r) || !Number.isSafeInteger(r.id) || !KINDS.includes(r.kind) || !isPath(r.path) ||
    typeof r.slug !== "string" || typeof r.title !== "string" || typeof r.excerpt !== "string" ||
    !isOptional(r.date, "string") || !isOptional(r.modified, "string") ||
    !isNodes(r.nodes) || !Array.isArray(r.images) || !Array.isArray(r.categories) ||
    !(r.forms === undefined || (Array.isArray(r.forms) && r.forms.every(isForm))) ||
    !(r.removed === undefined || isCounts(r.removed)) ||
    !isOptional(r.productType, "string") || !isOptional(r.purchasable, "boolean") ||
    !isOptional(r.inStock, "boolean"))
    fail("Invalid release record");
  if (!r.images.every((i) => isObject(i) && typeof i.src === "string" && typeof i.alt === "string"))
    fail("Invalid release record images");
  if (!r.categories.every((c) => isObject(c) && Number.isSafeInteger(c.id) && typeof c.name === "string" && isPath(c.path)))
    fail("Invalid release record categories");
  const price = r.price;
  if (price !== undefined && price !== null && !(isObject(price) &&
    Number.isFinite(price.amount) && (price.amount as number) >= 0 &&
    (price.regular === undefined || price.regular === null || Number.isFinite(price.regular)) &&
    price.currency === "IDR"))
    fail("Invalid release record price");
  if (r.purchaseUrl !== undefined && r.purchaseUrl !== null &&
    (r.kind !== "product" || typeof r.purchaseUrl !== "string"))
    fail("Invalid release record purchaseUrl");
  if (r.shortNodes !== undefined && r.shortNodes !== null && !isNodes(r.shortNodes))
    fail("Invalid release record shortNodes");
  return r as SiteRecord;
}

/** Check parsed JSON against the v2 rules: version, approval, record shape, paths, redirects, media. */
export function validateRelease(data: unknown): Release {
  if (!isObject(data) || data.version !== 2 || data.approved !== true || data.source !== SOURCE ||
    typeof data.builtAt !== "string" || !Array.isArray(data.records) || data.records.length > MAX_RECORDS || !isObject(data.approval) ||
    typeof data.approval.approvedAt !== "string" || typeof data.approval.reviewDigest !== "string" || !/^[a-f0-9]{64}$/i.test(data.approval.reviewDigest) ||
    !Array.isArray(data.retired) || !isObject(data.redirects) || !isObject(data.media))
    fail("Invalid release");
  const paths = new Set<string>();
  for (const value of data.records) {
    const { path } = validateRecord(value);
    if (paths.has(path)) fail("Duplicate release record path");
    paths.add(path);
  }
  if (!data.retired.every(isPath)) fail("Invalid retired path");
  for (const [source, target] of Object.entries(data.redirects)) {
    if (!isPath(source) || typeof target !== "string" || !paths.has(target)) fail("Invalid redirect target");
    if (paths.has(source)) fail("Redirect source is a live record");
  }
  if (!Object.values(data.media).every(isMediaPath)) fail("Invalid local media mapping");
  return data as unknown as Release;
}

/** In-memory view of a release, built once per run. */
export class MainSiteIndex {
  readonly byPath = new Map<string, SiteRecord>();
  readonly byId = new Map<number, SiteRecord>();
  /** Keyed by category path, in UTF-8 byte order. Posts newest first, products in release order. */
  readonly categories: ReadonlyMap<string, CategoryEntry>;
  /** Every renderable path (record and category paths), in UTF-8 byte order. */
  readonly paths: ReadonlySet<string>;

  constructor(readonly release: Release) {
    const categories = new Map<string, CategoryEntry>();
    for (const record of release.records) {
      this.byPath.set(record.path, record);
      this.byId.set(record.id, record);
      if (record.kind !== "product" && record.kind !== "post") continue;
      for (const category of record.categories) {
        let entry = categories.get(category.path);
        if (!entry) categories.set(category.path, (entry = { category, kind: record.kind, records: [] }));
        entry.records.push(record);
      }
    }
    for (const entry of categories.values())
      if (entry.kind === "post") entry.records.sort((a, b) => compareUtf8(b.date ?? "", a.date ?? ""));
    this.categories = new Map([...categories].sort(([a], [b]) => compareUtf8(a, b)));
    this.paths = new Set(sortedStrings([...this.byPath.keys(), ...categories.keys()]));
  }

  static fromJson(text: string): MainSiteIndex {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch (error) {
      throw new Error(`Invalid release JSON: ${(error as Error).message}`);
    }
    return new MainSiteIndex(validateRelease(data));
  }

  /** Load `<dir>/release.json`; files over MAX_BYTES are refused. */
  static load(dir: string): MainSiteIndex {
    const path = join(dir, "release.json");
    let text: string;
    try {
      if (statSync(path).size > MAX_BYTES) fail("Release too large");
      text = decodeUtf8(readFileSync(path));
    } catch (error) {
      if ((error as Error).message === "Release too large") throw error;
      throw new Error(`Cannot read ${path}: ${(error as Error).message}`);
    }
    return MainSiteIndex.fromJson(text);
  }

  /** All records of one kind, in release order. */
  recordsOfKind(kind: Kind): SiteRecord[] {
    return this.release.records.filter((record) => record.kind === kind);
  }

  /** Resolve an internal legacy link to a renderable path. */
  resolveLink(href: string): string | null {
    return resolveInternalLink(href, { paths: this.paths, redirects: this.release.redirects });
  }
}
