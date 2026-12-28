import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildLedger, writeLedger } from "./build";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "check-build-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function fixture(): void {
  mkdirSync(join(dir, "rea"));
  writeFileSync(join(dir, "rea/page-a.json"), JSON.stringify({ records: [{ evidence_id: "e1" }] }));
  writeFileSync(join(dir, "rea/broken.json"), "{not json");
  writeFileSync(join(dir, "rea/ignored.txt"), "x");
  writeFileSync(join(dir, "snapshot.json"), JSON.stringify({ records: [{ id: 1, kind: "post", path: "/p/", title: "P" }] }));
}

describe("buildLedger", () => {
  test("orders rows and counts limitations", () => {
    fixture();
    const { ledger, counts } = buildLedger(dir, new Date(0));
    expect(counts).toEqual({ rea: 2, rest: 1, withLimitations: 2 });
    expect(ledger.builtAt).toBe("1970-01-01T00:00:00.000Z");
    expect(ledger.rows.map((row) => row.name)).toEqual(["broken", "page-a", "post-1"]);
    expect(ledger.rows[0]).toMatchObject({ limitations: ["no evidence record", "invalid JSON"] });
  });

  test("a missing folder gives an empty ledger", () => {
    expect(buildLedger(dir, new Date()).counts).toEqual({ rea: 0, rest: 0, withLimitations: 0 });
  });

  test("writes a private file", () => {
    fixture();
    const out = join(dir, "out");
    const target = writeLedger(out, buildLedger(dir, new Date(0)).ledger);
    expect(statSync(target).mode & 0o777).toBe(0o600);
    expect(statSync(out).mode & 0o777).toBe(0o700);
    expect(JSON.parse(readFileSync(target, "utf8")).rows.length).toBe(3);
  });
});
