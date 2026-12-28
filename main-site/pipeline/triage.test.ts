import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { recordDigest, recordKey, reviewDigest } from "./digest";
import { dryRun, finalize, writeTriage } from "./triage";
import type { Entry } from "./triage-rules";

const make = (id: number, kind: string, path: string, title: string, text: string): Entry => ({
  id, kind, path, slug: path.split("/").filter(Boolean).pop() ?? "home", title,
  date: null, modified: null, excerpt: "", nodes: [{ tag: "p", children: [{ text }] }],
  forms: [], removed: {}, images: [], categories: [],
});
const kitchen = Array(12).fill("Selang kompor gas dan regulator tabung elpiji untuk dapur keluarga.").join(" ");
const records = [
  make(1, "page", "/", "Beranda", "Selamat datang di toko Gascomp."),
  make(2, "post", "/tips/", "Tips dapur", kitchen),
  make(3, "post", "/judi/", "Judi online togel", "x"),
  make(4, "post", "/promo/", "Promo regulator", `${kitchen} Hanya Rp 100.000 hari ini.`),
];

const directories: string[] = [];
afterAll(() => directories.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const save = (dir: string, name: string, value: unknown) => writeFileSync(join(dir, name), JSON.stringify(value));
const load = (dir: string, name: string) => JSON.parse(readFileSync(join(dir, name), "utf8"));

function fixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "triage-"));
  directories.push(dir);
  save(dir, "snapshot.json", { version: 2, records });
  return dir;
}

/** Reviewer decisions, stamped with the digest of the reviewed record unless the test sets one. */
function review(dir: string, ...decisions: Entry[]): void {
  const digests = new Map(records.map((r) => [recordKey(r), recordDigest(r)]));
  save(dir, "review.agent.json", { decisions: decisions.map((d) => ({ digest: digests.get(String(d.key)), ...d })) });
}
const promo = (extra: Entry = {}): Entry => ({ key: "post-4", action: "keep", reason: "ok", ...extra });

function proposal(): string {
  const dir = fixture();
  writeTriage(dir);
  return dir;
}

test("a dry run counts and writes nothing", () => {
  const dir = fixture();
  expect(dryRun(dir)).toMatchObject({ records: 4, keep: 2, drop: 1, needsAgent: 1, written: false });
  expect(readdirSync(dir)).toEqual(["snapshot.json"]);
});

test("writing produces the proposed and pending files with mode 0600", () => {
  const dir = fixture();
  expect(writeTriage(dir)).toEqual({ proposed: 3, needsAgent: 1, written: true });
  expect(load(dir, "review.proposed.json").decisions).toHaveLength(3);
  expect(load(dir, "review.pending.json")[0].key).toBe("post-4");
  expect(statSync(join(dir, "review.pending.json")).mode & 0o777).toBe(0o600);
  expect(existsSync(join(dir, "review.json"))).toBe(false);
});

test("the snapshot must be version 2", () => {
  const dir = fixture();
  save(dir, "snapshot.json", { version: 1, records });
  expect(() => dryRun(dir)).toThrow("snapshot.json must be version 2");
});

describe("finalize", () => {
  test("merges in snapshot order, writes the summary and refuses to overwrite", () => {
    const dir = proposal();
    review(dir, promo({ action: "drop", reason: " Promo kedaluwarsa ", redirectTo: "/" }));
    const result = finalize(dir, false);
    const bytes = readFileSync(join(dir, "review.json"));
    expect(result).toEqual({ decisions: 4, reviewDigest: reviewDigest(bytes), written: true });
    const { decisions } = load(dir, "review.json");
    expect(decisions.map((d: Entry) => d.key)).toEqual(records.map(recordKey));
    expect(decisions[3]).toEqual({
      key: "post-4", digest: recordDigest(records[3]), action: "drop", reason: "Promo kedaluwarsa",
      rule: "agent-review", signals: [], redirectTo: "/",
    });
    expect(readFileSync(join(dir, "review-summary.md"), "utf8")).toContain(reviewDigest(bytes));
    expect(() => finalize(dir, false)).toThrow("review.json exists; use --replace to overwrite it");
    finalize(dir, true);
    expect(readdirSync(dir).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });

  test("curated nodes are listed in the summary", () => {
    const dir = proposal();
    review(dir, promo({ keepNodes: [0] }));
    finalize(dir, false);
    expect(readFileSync(join(dir, "review-summary.md"), "utf8")).toContain("Hanya 1 dari 1 blok yang diterbitkan.");
    expect(load(dir, "review.json").decisions[3].keepNodes).toEqual([0]);
  });

  test.each([
    ["an incomplete review", [], "Missing decision for post-4"],
    ["an empty reason", [promo({ reason: "  " })], "Empty reason for post-4"],
    ["a redirect to a dropped record", [promo({ action: "drop", redirectTo: "/judi/" })], "not a kept record"],
    ["an unknown key", [promo({ key: "post-9" })], "Unknown record key post-9"],
    ["a second decision", [promo({ key: "post-2" })], "Duplicate decision post-2"],
    ["an unknown action", [promo({ action: "maybe" })], "Invalid action for post-4"],
    ["indexes outside the record", [promo({ keepNodes: [1] })], "Curated node indexes"],
    ["null indexes", [promo({ keepNodes: null })], "Curated node indexes"],
    ["a wrong digest", [promo({ digest: "0".repeat(64) })], "missing the reviewed digest or is stale"],
    ["a missing digest", [promo({ digest: undefined })], "missing the reviewed digest or is stale"],
  ] as [string, Entry[], string][])("refuses %s", (_, decisions, message) => {
    const dir = proposal();
    review(dir, ...decisions);
    expect(() => finalize(dir, false)).toThrow(message);
    expect(existsSync(join(dir, "review.json"))).toBe(false);
  });

  test("refuses a missing file, a changed snapshot and a dropped home page", () => {
    const dir = proposal();
    expect(() => finalize(dir, false)).toThrow("ENOENT: no such file or directory, open");
    review(dir, promo());
    const proposed = load(dir, "review.proposed.json");
    save(dir, "review.proposed.json", {
      decisions: proposed.decisions.map((d: Entry) => (d.key === "page-1" ? { ...d, action: "drop" } : d)),
    });
    expect(() => finalize(dir, false)).toThrow("The home page must be kept");
    save(dir, "snapshot.json", { version: 2, records: records.map((r) => (r.id === 2 ? { ...r, title: "Berubah" } : r)) });
    expect(() => finalize(dir, false)).toThrow("Stale digest for post-2");
    expect(existsSync(join(dir, "review.json"))).toBe(false);
  });
});
