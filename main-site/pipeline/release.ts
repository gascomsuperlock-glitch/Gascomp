// Release selection and curation, the owner approval, and release preparation: the approved
// review becomes `release.json` with mirrored local images.

import { chmodSync, linkSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { landingImages, landingSourceMismatches } from "../core/landing";
import { MAX_BYTES, validateRelease } from "../core/release";
import type { Approval, ContentNode, Release, ReviewDecision, SiteRecord } from "../core/types";
import { atomicWrite, decodeUtf8, errorMessage, readJson, readJsonOr, temporaryPath, writeNew } from "../lib/io";
import { isCalendarDay, safeUrl, SOURCE_ORIGIN, sourcePath, utf16Prefix } from "./content";
import { recordDigest, recordKey, reviewDigest } from "./digest";
import type { Sleep } from "./export";
import type { Transport } from "./http";
import { type CachedImage, cachedImage, MirrorError, mirrorImage, type Policy } from "./media";

type Dict = Record<string, unknown>;
const isObject = (value: unknown): value is Dict =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const nonBlank = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";

/** Ascending, non-negative, unique safe integers. */
export const validKeepNodes = (indexes: unknown): indexes is number[] =>
  Array.isArray(indexes) && indexes.every((index, i) =>
    Number.isSafeInteger(index) && index >= 0 && (i === 0 || index > indexes[i - 1]));

/** Plain text used to rebuild the excerpt of a curated record. */
function excerptOf(nodes: ContentNode[]): string {
  const parts: string[] = [];
  const visit = (items: ContentNode[]) => {
    for (const node of items) {
      if (typeof node.text === "string") parts.push(node.text);
      if (Array.isArray(node.children)) visit(node.children);
      parts.push(" ");
    }
  };
  visit(nodes);
  const text = parts.join(" ").replace(/\s+/g, " ").trim();
  return text.length <= 320 ? text : `${utf16Prefix(text, 319).replace(/\s+\S*$/, "")}…`;
}

/**
 * Publish only the reviewed top-level body nodes of a kept record, with the excerpt rebuilt from
 * them. Without `keepNodes` the record is returned unchanged.
 */
export function curateRecord(record: SiteRecord, keepNodes: unknown): SiteRecord {
  if (keepNodes === undefined || keepNodes === null) return record;
  const nodes = list(record.nodes) as ContentNode[];
  if (!validKeepNodes(keepNodes) || keepNodes.some((index) => index >= nodes.length))
    throw new Error("Curated node indexes must be ascending and within the record");
  const selected = keepNodes.map((index) => nodes[index]!);
  return { ...record, nodes: selected, excerpt: excerptOf(selected) };
}

const isDigest = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{64}$/i.test(value);

/** An ISO 8601 UTC timestamp that names a real moment (24:00:00 is midnight). */
function validApprovedAt(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})(?:\.[0-9]+)?Z$/.exec(value);
  if (!match) return false;
  const [, year, month, day, hour, minute, second] = match.map(Number) as number[];
  return isCalendarDay(year!, month!, day!) &&
    ((hour! < 24 && minute! < 60 && second! < 60) || (hour === 24 && minute === 0 && second === 0));
}

function validDecision(value: unknown): value is ReviewDecision {
  return isObject(value) && nonBlank(value.key) && (value.action === "keep" || value.action === "drop") &&
    nonBlank(value.reason) && nonBlank(value.rule) &&
    Array.isArray(value.signals) && value.signals.every((signal) => typeof signal === "string") &&
    (!("redirectTo" in value) || (value.action === "drop" && typeof value.redirectTo === "string")) &&
    (!("keepNodes" in value) || (value.action === "keep" && validKeepNodes(value.keepNodes)));
}

export function selectRelease(
  snapshot: unknown,
  review: unknown,
  approval: unknown,
  currentReviewDigest: string,
): Release {
  if (!isObject(snapshot) || !isObject(review) || snapshot.version !== 2 || review.version !== 2 ||
    snapshot.source !== SOURCE_ORIGIN || !Array.isArray(snapshot.records) || !Array.isArray(review.decisions))
    throw new Error("Invalid migration input");
  if (!isObject(approval) || !isDigest(approval.reviewDigest) || approval.reviewDigest !== currentReviewDigest ||
    !nonBlank(approval.quote) || !validApprovedAt(approval.approvedAt))
    throw new Error("Missing, invalid or mismatching approval for current review digest");
  const decisions = new Map<string, ReviewDecision>();
  for (const decision of review.decisions) {
    if (!validDecision(decision) || decisions.has(decision.key))
      throw new Error("Every decision requires a unique key, action, reason, rule and signals");
    decisions.set(decision.key, decision);
  }
  if (decisions.size !== snapshot.records.length) throw new Error("Every source record must be reviewed");
  const records: SiteRecord[] = [];
  const retired: string[] = [];
  const redirects: [string, string][] = [];
  const keys = new Set<string>();
  const seen = new Set<string>();
  for (const record of snapshot.records as SiteRecord[]) {
    const key = recordKey(record);
    if (keys.has(key)) throw new Error("Duplicate record key");
    keys.add(key);
    const decision = decisions.get(key);
    if (!decision || decision.digest !== recordDigest(record)) throw new Error("Review is missing or stale");
    const path = sourcePath(`${SOURCE_ORIGIN}${record.path}`);
    if (seen.has(path)) throw new Error("Duplicate permalink");
    seen.add(path);
    if (decision.action === "keep") records.push(curateRecord(record, decision.keepNodes));
    else if (decision.redirectTo !== undefined) redirects.push([path, decision.redirectTo]);
    else retired.push(path);
  }
  const kept = new Set(records.map((record) => record.path));
  if (!kept.has("/")) throw new Error("A reviewed home page is required");
  if (redirects.some(([path, target]) => path === target || !kept.has(target)))
    throw new Error("Redirect target must be a different kept record path");
  return {
    version: 2,
    approved: true,
    source: SOURCE_ORIGIN,
    builtAt: new Date().toISOString(),
    approval: { reviewDigest: approval.reviewDigest, approvedAt: approval.approvedAt as string },
    records,
    retired,
    redirects: Object.fromEntries(redirects),
    media: {},
  };
}

/** Every image source, unique, in first-use order. */
export function collectImages(records: readonly SiteRecord[]): string[] {
  const sources = new Set<string>();
  const visit = (nodes: unknown) => {
    for (const node of list(nodes) as ContentNode[]) {
      if (node.tag === "img" && node.src) sources.add(node.src);
      visit(node.children);
    }
  };
  for (const record of records) {
    visit(record.nodes);
    visit(record.shortNodes);
    for (const image of list(record.images)) {
      if (isObject(image) && typeof image.src === "string") sources.add(image.src);
    }
  }
  return [...sources];
}

function readReview(directory: string): Buffer {
  try {
    return readFileSync(join(directory, "review.json"));
  } catch (error) {
    throw new Error(`review.json: ${errorMessage(error)}`);
  }
}

/** Bind the owner's words to the digest of the current `review.json`. */
export function recordApproval(directory: string, digest: string, quote: string, replace: boolean) {
  if (!isDigest(digest)) throw new Error("A SHA-256 review digest is required");
  if (!quote.trim() || quote.length > 500) throw new Error("Approval quote must contain 1 to 500 characters");
  const current = reviewDigest(readReview(directory));
  if (digest !== current) throw new Error("Review digest mismatch; review the current file before approving");
  const approval: Approval = { reviewDigest: current, approvedAt: new Date().toISOString(), quote };
  const destination = join(directory, "approval.json");
  const temporary = temporaryPath(join(directory, "approval"));
  writeNew(temporary, JSON.stringify(approval));
  try {
    // Linking publishes the complete file atomically without overwriting a concurrent approval.
    if (replace) renameSync(temporary, destination);
    else linkSync(temporary, destination);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST")
      throw new Error("Approval already exists; use --replace to replace it");
    throw error;
  } finally {
    rmSync(temporary, { force: true });
  }
  return { reviewDigest: current, approvedAt: approval.approvedAt, written: true };
}

/** Count only, write a pending `review.json` (never overwriting), or write `release.json`. */
export type ReleaseMode = "dry-run" | "review-template" | "write";

/** Collaborators of `prepareRelease`, injected so tests avoid the network and real waiting. */
export type ReleaseEnv = {
  transport: Transport;
  sleep: Sleep;
  /** Test hook: replaces the landing image list and skips the landing source check. */
  landingImages: string[] | null;
};

/** Mirror one image; a dropped connection is retried twice, five seconds apart. */
async function mirrorWithRetry(url: string, env: ReleaseEnv): Promise<CachedImage | { policy: Policy }> {
  for (let attempt = 1; ; attempt++) {
    try {
      const { hash, bytes } = await mirrorImage(url, env.transport);
      return { filename: `${hash}.webp`, bytes };
    } catch (error) {
      if (!(error instanceof MirrorError)) throw error;
      if (error.policy) return { policy: error.policy };
      if (attempt >= 3) throw new Error(`${error.message} for ${URL.parse(url)?.pathname ?? url}`);
      await env.sleep(5000);
    }
  }
}

export async function prepareRelease(directory: string, mode: ReleaseMode, env: ReleaseEnv) {
  const snapshot = readJson(join(directory, "snapshot.json"));
  if (!isObject(snapshot) || snapshot.version !== 2 || !Array.isArray(snapshot.records))
    throw new Error("Snapshot version 2 is required");
  const sourceRecords = snapshot.records as SiteRecord[];
  if (mode === "review-template") {
    const decisions = sourceRecords.map((record) => ({
      key: recordKey(record), digest: recordDigest(record),
      action: "pending", reason: "", rule: "", signals: [],
    }));
    writeNew(join(directory, "review.json"), JSON.stringify({ version: 2, decisions }, null, 2));
    return { template: true, written: true };
  }
  if (env.landingImages === null) {
    if (!sourceRecords.every((r) => isObject(r) && typeof r.path === "string" && Array.isArray(r.nodes)))
      throw new Error("Snapshot records are not valid");
    const mismatches = landingSourceMismatches(sourceRecords);
    const first = mismatches[0];
    if (first)
      throw new Error(
        `Landing source mismatches: ${mismatches.length}; "${utf16Prefix(first.text, 60)}" at ${first.path} node ${first.node}`,
      );
  }
  const reviewBytes = readReview(directory);
  const digest = reviewDigest(reviewBytes);
  const readApproval = () => readJsonOr(join(directory, "approval.json"), null);
  const approval = readApproval();
  const release = selectRelease(snapshot, JSON.parse(decodeUtf8(reviewBytes)), approval, digest);
  // The site build refuses an invalid release, so it must never replace a good one.
  validateRelease(release);
  const landing = env.landingImages ?? landingImages();
  const images = [...new Set([...collectImages(release.records), ...landing])];
  const cacheFile = join(directory, "media-cache.json");
  const cacheData = readJsonOr(cacheFile, {});
  if (!isObject(cacheData)) throw new Error("Invalid media cache index");
  const cache = new Map(Object.entries(cacheData));
  const stagingDirectory = join(directory, "product-media-staging");
  const staging = readJsonOr(join(stagingDirectory, "manifest.json"), {});
  const staged = new Map<string, string>();
  for (const entry of list(isObject(staging) ? staging.results : undefined)) {
    if (isObject(entry) && typeof entry.url === "string" && typeof entry.hash === "string" &&
      /^[0-9a-f]{64}$/.test(entry.hash))
      staged.set(entry.url, `${entry.hash}.webp`);
  }
  const mediaDirectory = join(directory, "media");
  // `copy` marks bytes that still have to be written into the media directory.
  const available = new Map<string, CachedImage & { copy: boolean }>();
  for (const url of images) {
    if (safeUrl(url, true) === null) throw new Error("Image source is not allowed");
    const name = cache.get(url);
    const cached = await cachedImage(mediaDirectory, typeof name === "string" ? name : null);
    const found = cached ?? (await cachedImage(stagingDirectory, staged.get(url) ?? null));
    if (found) available.set(url, { ...found, copy: !cached });
  }
  const write = mode === "write";
  const keptOf = (kind: string) => release.records.filter((record) => record.kind === kind).length;
  const counts = {
    records: release.records.length,
    kept: { page: keptOf("page"), post: keptOf("post"), product: keptOf("product"), guide: keptOf("guide") },
    retired: release.retired.length,
    redirects: Object.keys(release.redirects).length,
    landingImages: landing.length,
    images: images.length,
    imagesToFetch: images.length - available.size,
    imagesAlreadyCached: available.size,
    written: write,
  };
  if (!write) return counts;
  mkdirSync(mediaDirectory, { recursive: true });
  chmodSync(mediaDirectory, 0o700);
  let downloaded = false;
  const skipped: { url: string; reason: Policy }[] = [];
  const media: [string, string][] = [];
  for (const url of images) {
    let image = available.get(url);
    if (!image) {
      // Waiting after each completed download also spaces download starts by at least one second.
      if (downloaded) await env.sleep(1000);
      downloaded = true;
      const mirrored = await mirrorWithRetry(url, env);
      // Unmapped images are never rendered, so the page is published without this one.
      if ("policy" in mirrored) {
        skipped.push({ url, reason: mirrored.policy });
        continue;
      }
      image = { ...mirrored, copy: true };
    }
    if (image.copy) {
      atomicWrite(join(mediaDirectory, image.filename), image.bytes);
    }
    cache.set(url, image.filename);
    atomicWrite(cacheFile, JSON.stringify(Object.fromEntries(cache)));
    media.push([url, `/main-media/${image.filename}`]);
  }
  atomicWrite(join(directory, "media-skipped.json"), JSON.stringify(skipped));
  release.media = Object.fromEntries(media);
  const text = JSON.stringify(validateRelease(release));
  if (Buffer.byteLength(text) > MAX_BYTES) throw new Error("Release too large");
  // Downloads take minutes; the owner may have changed the review or the approval meanwhile.
  if (reviewDigest(readReview(directory)) !== digest || !isDeepStrictEqual(readApproval(), approval))
    throw new Error("Review or approval changed while the release was prepared");
  atomicWrite(join(directory, "release.json"), text);
  return { ...counts, imagesSkipped: skipped.length };
}
