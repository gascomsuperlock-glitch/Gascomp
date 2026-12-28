// Builds `ledger.json` from REA evidence (`<data>/rea/*.json`) and the optional snapshot.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { atomicWrite, createPrivateDir, isNotFound } from "../lib/io";
import { sortedStrings } from "../lib/order";
import { bulkRows, parseEvidence, type ReaRow, type RestRow } from "./ledger";

export type LedgerRow = ReaRow | RestRow;
export type Ledger = { version: 1; builtAt: string; rows: LedgerRow[] };
export type Counts = { rea: number; rest: number; withLimitations: number };

/** A JSON file: its value, `undefined` when absent, or `invalid` when unreadable or not JSON. */
function readEvidence(path: string): { value: unknown; invalid: boolean } {
  try {
    return { value: JSON.parse(readFileSync(path, "utf8")), invalid: false };
  } catch (error) {
    return { value: undefined, invalid: !isNotFound(error) };
  }
}

function evidenceFiles(folder: string): string[] {
  try {
    return sortedStrings(readdirSync(folder).filter((name) => name.endsWith(".json")));
  } catch {
    return [];
  }
}

/** Builds the ledger from `dataDir`. Reads only; nothing is written. */
export function buildLedger(dataDir: string, now: Date): { ledger: Ledger; counts: Counts } {
  const folder = join(dataDir, "rea");
  const reaRows = evidenceFiles(folder).map((file) => {
    const { value, invalid } = readEvidence(join(folder, file));
    const row = parseEvidence(value, file.slice(0, -".json".length));
    if (invalid || value === null) row.limitations.push("invalid JSON");
    return row;
  });
  const snapshot = readEvidence(join(dataDir, "snapshot.json")).value;
  const restRows = snapshot ? bulkRows(snapshot) : [];
  return {
    ledger: { version: 1, builtAt: now.toISOString(), rows: [...reaRows, ...restRows] },
    counts: {
      rea: reaRows.length,
      rest: restRows.length,
      withLimitations: reaRows.filter((row) => row.limitations.length).length,
    },
  };
}

/** Writes `ledger.json` into `dir` (mode 0600, directory 0700) through a temporary file and rename. */
export function writeLedger(dir: string, ledger: Ledger): string {
  createPrivateDir(dir);
  const target = join(dir, "ledger.json");
  atomicWrite(target, `${JSON.stringify(ledger, null, 2)}\n`);
  return target;
}
