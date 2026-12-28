// Checks a running build against the parity ledger.

import { errorMessage } from "../lib/io";
import { checkBase } from "./host";
import { header, type Transport } from "./http";
import {
  asArray, compareOutcome, type Expected, expectedOutcome, get, liveDelta, type Observed, releaseIndex,
} from "./ledger";
import { pageFacts } from "./page";

const MAX_FAILURES = 50;
const TIMEOUT_MS = 15_000;

export type ParityOptions = {
  base: string;
  limit: number | null;
  only: "rea" | "rest" | null;
  allowHost: string | null;
};

export type RuleStat = { passed: number; failed: number };
export type Failure = {
  name?: unknown;
  path: string;
  rule: string;
  expected: Expected;
  observed: Observed;
  differences: string[];
};
export type LiveDeltaNote = { name?: unknown; note: string };
export type ParitySummary = {
  total: number;
  passed: number;
  failed: number;
  /** Per-rule counters in first-seen order. */
  rules: Record<string, RuleStat>;
  failures: Failure[];
  liveDeltas: LiveDeltaNote[];
};

/** Requests one row's path and returns what was observed. */
async function observe(origin: string, path: string, transport: Transport): Promise<Observed> {
  const target = new URL(path, origin);
  if (target.origin !== origin) throw new Error("path leaves the base origin");
  const response = await transport({ method: "GET", url: target.href, accept: "text/html", timeoutMs: TIMEOUT_MS });
  const observed: Observed = { status: response.status, location: header(response, "location") };
  if (response.status === 200 && header(response, "content-type")?.toLowerCase().includes("html")) {
    const facts = pageFacts(response.body.toString("utf8"));
    observed.title = facts?.title ?? null;
    observed.canonical = facts?.canonical ?? null;
  }
  return observed;
}

/** Runs the parity check over the ledger rows against `options.base`, one request at a time. */
export async function runParity(
  options: ParityOptions,
  ledger: unknown,
  release: unknown,
  transport: Transport,
): Promise<ParitySummary> {
  const origin = checkBase(options.base, options.allowHost);
  const index = releaseIndex(release);
  let rows = asArray(get(ledger, "rows"));
  if (options.only) rows = rows.filter((row) => get(row, "source") === options.only);
  if (options.limit) rows = rows.slice(0, options.limit);
  const summary: ParitySummary = { total: 0, passed: 0, failed: 0, rules: {}, failures: [], liveDeltas: [] };
  for (const row of rows) {
    const expected = expectedOutcome(row, index);
    summary.total++;
    const requested = get(row, "requested");
    const path = String(get(requested, "path") ?? "/") + String(get(requested, "query") ?? "");
    let observed: Observed = {};
    let differences: string[];
    try {
      observed = await observe(origin, path, transport);
      differences = compareOutcome(expected, observed).differences;
    } catch (error) {
      differences = [`request failed: ${errorMessage(error)}`];
    }
    const stat = summary.rules[expected.rule] ??= { passed: 0, failed: 0 };
    const name = get(row, "name");
    if (!differences.length) {
      summary.passed++;
      stat.passed++;
    } else {
      summary.failed++;
      stat.failed++;
      if (summary.failures.length < MAX_FAILURES)
        summary.failures.push({ name, path, rule: expected.rule, expected, observed, differences });
    }
    const note = liveDelta(row, expected);
    if (note !== null) summary.liveDeltas.push({ name, note });
  }
  return summary;
}
