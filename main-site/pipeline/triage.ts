// The triage steps over the data directory: a dry run, writing the proposal, and finalizing it
// together with the reviewer's decisions into `review.json`.

import { linkSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { SiteRecord } from "../core/types";
import { atomicWrite, decodeUtf8, errorMessage, isNotFound, temporaryPath, writeNew } from "../lib/io";
import { recordDigest, recordKey, reviewDigest } from "./digest";
import { curateRecord } from "./release";
import { entry, type Entry, str, triageSnapshot } from "./triage-rules";
import { summarize } from "./triage-summary";

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

function readJson(path: string): unknown {
  try {
    // A replaced byte would silently change record digests, so bad UTF-8 is an error.
    return JSON.parse(decodeUtf8(readFileSync(path)));
  } catch (error) {
    if (isNotFound(error)) throw new Error(`ENOENT: no such file or directory, open '${path}'`);
    throw new Error(`${path}: ${errorMessage(error)}`);
  }
}

function readSnapshot(directory: string): { records: Entry[] } {
  const { version, records } = entry(readJson(join(directory, "snapshot.json")));
  if (version !== 2 || !Array.isArray(records)) throw new Error("snapshot.json must be version 2");
  return { records: records.map(entry) };
}

/** Counts per rule and action; writes nothing. */
export function dryRun(directory: string): unknown {
  const { decisions, pending } = triageSnapshot(readSnapshot(directory));
  const rules: Record<string, number> = {};
  for (const { rule, action } of decisions) {
    const name = `${rule}:${action}`;
    rules[name] = (rules[name] ?? 0) + 1;
  }
  const count = (action: string): number => decisions.filter((d) => d.action === action).length;
  return {
    records: decisions.length + pending.length,
    rules,
    keep: count("keep"),
    drop: count("drop"),
    needsAgent: pending.length,
    written: false,
  };
}

/** Write `review.proposed.json` and `review.pending.json`, never `review.json`. */
export function writeTriage(directory: string): unknown {
  const { decisions, pending } = triageSnapshot(readSnapshot(directory));
  atomicWrite(join(directory, "review.proposed.json"), json({ version: 2, decisions }));
  atomicWrite(join(directory, "review.pending.json"), json(pending));
  return { proposed: decisions.length, needsAgent: pending.length, written: true };
}

/**
 * Merge the proposed and the reviewer's decisions into `review.json`, then write
 * `review-summary.md`. An existing `review.json` is only overwritten with `replace`.
 */
export function finalize(directory: string, replace: boolean): unknown {
  const snapshot = readSnapshot(directory);
  const proposed = entry(readJson(join(directory, "review.proposed.json"))).decisions;
  const agent = entry(readJson(join(directory, "review.agent.json"))).decisions;
  if (!Array.isArray(proposed) || !Array.isArray(agent))
    throw new Error("Proposed and agent files must contain decisions arrays");
  const byKey = new Map(snapshot.records.map((r) => [recordKey(r), r]));
  const merged = new Map<string, Entry>();

  const lookup = (item: unknown): { d: Entry; key: string; record: Entry } => {
    const d = entry(item);
    const key = String(d.key);
    const record = typeof d.key === "string" ? byKey.get(d.key) : undefined;
    if (!record) throw new Error(`Unknown record key ${key}`);
    if (merged.has(key)) throw new Error(`Duplicate decision ${key}`);
    return { d, key, record };
  };

  for (const item of proposed) {
    const { d, key, record } = lookup(item);
    if (d.digest !== recordDigest(record)) throw new Error(`Stale digest for ${key}; run --write again`);
    merged.set(key, d);
  }
  for (const item of agent) {
    const { d, key, record } = lookup(item);
    const { action, redirectTo, keepNodes } = d;
    if (action !== "keep" && action !== "drop") throw new Error(`Invalid action for ${key}`);
    // The reviewer states which record version was read; a changed record needs a new review.
    const digest = recordDigest(record);
    if (d.digest !== digest) throw new Error(`Agent decision for ${key} is missing the reviewed digest or is stale`);
    if (keepNodes !== undefined) {
      // `null` is not "no curation" here: the reviewer wrote something that is not a list.
      if (keepNodes === null) throw new Error("Curated node indexes must be ascending and within the record");
      curateRecord(record as unknown as SiteRecord, keepNodes);
    }
    merged.set(key, {
      key: d.key,
      digest,
      action,
      reason: str(d.reason).trim(),
      rule: "agent-review",
      signals: [],
      ...(redirectTo ? { redirectTo } : {}),
      ...(keepNodes === undefined ? {} : { keepNodes }),
    });
  }

  const decisions = snapshot.records.map((record) => {
    const key = recordKey(record);
    const d = merged.get(key);
    if (!d) throw new Error(`Missing decision for ${key}`);
    if (!d.reason) throw new Error(`Empty reason for ${d.key}`);
    return d;
  });
  const pathOf = (d: Entry): unknown => byKey.get(String(d.key))?.path;
  const kept = new Set(decisions.filter((d) => d.action === "keep").map(pathOf));
  for (const d of decisions)
    if (d.redirectTo && (d.action !== "drop" || typeof d.redirectTo !== "string" || !kept.has(d.redirectTo)))
      throw new Error(`Redirect target of ${d.key} is not a kept record`);
  if ([...byKey.values()].some((r) => r.path === "/") && !kept.has("/"))
    throw new Error("The home page must be kept");

  const review = { version: 2, decisions };
  const bytes = json(review);
  const digest = reviewDigest(bytes);
  const target = join(directory, "review.json");
  const temporary = temporaryPath(target);
  try {
    writeNew(temporary, bytes);
    // A hard link fails when the target exists, so no earlier review is lost by accident.
    if (replace) renameSync(temporary, target);
    else linkSync(temporary, target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST" && !replace)
      throw new Error("review.json exists; use --replace to overwrite it");
    throw error;
  } finally {
    rmSync(temporary, { force: true });
  }
  atomicWrite(join(directory, "review-summary.md"), summarize(snapshot, review, digest));
  return { decisions: decisions.length, reviewDigest: digest, written: true };
}
