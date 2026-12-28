import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { MainSiteIndex } from "../core/release";
import { compareTrees } from "../check/verify";
import { checkTarget, writeFixture } from "./fixture";

const root = mkdtempSync(join(tmpdir(), "gs-fixture-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const repo = resolve(import.meta.dirname, "../..");
const data = join(root, "data");

test("writes a loadable release and refuses to overwrite it", async () => {
  const out = join(root, "out");
  expect(await writeFixture(out, false, data)).toEqual({ target: out, records: 36 });
  expect(MainSiteIndex.load(out).release.records).toHaveLength(36);
  expect(readdirSync(join(out, "media"))).toHaveLength(1);
  await expect(writeFixture(out, false, data)).rejects.toThrow("--replace");
  await writeFixture(out, true, data);
});

const reference = join(repo, ".data/main-site/reference-rust/fixture-data");
test.skipIf(!existsSync(reference))("equals the reference tree", async () => {
  const out = join(root, "reference");
  await writeFixture(out, false, data);
  expect(compareTrees(reference, out)).toEqual({ files: 2, missing: [], extra: [], changed: [] });
});

test("refuses relative paths and anything touching a data directory", () => {
  for (const out of ["", "relative/dir"]) expect(() => checkTarget(out, data)).toThrow("absolute");
  const link = join(root, "link");
  symlinkSync(root, link);
  const linkedMedia = mkdtempSync(join(root, "linked-"));
  symlinkSync(data, join(linkedMedia, "media"));
  const real = join(repo, ".data/main-site");
  for (const out of [
    data, `${data}/`, join(data, "deeper"), root, "/", join(link, "data"), join(root, "DATA"), linkedMedia,
    real, join(real, "x"), join(repo, ".data"), repo, join(repo, ".DATA/Main-Site"),
  ])
    expect(() => checkTarget(out, data), out).toThrow("Refusing");
  expect(() => checkTarget(`${link}/../elsewhere`, data)).toThrow("..");
  expect(checkTarget(join(root, "data-other"), data)).toBe(join(root, "data-other"));
});
