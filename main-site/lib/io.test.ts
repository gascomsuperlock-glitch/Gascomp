import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  atomicWrite, createPrivateDir, errorMessage, isNotFound, readJson, readJsonOr, temporaryPath, writeNew,
} from "./io";

const dir = mkdtempSync(join(tmpdir(), "main-site-io-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const mode = (path: string) => statSync(path).mode & 0o777;

test("temporary names are unique siblings of the target", () => {
  const target = join(dir, "a.json");
  const [first, second] = [temporaryPath(target), temporaryPath(target)];
  expect(first).not.toBe(second);
  expect(dirname(first)).toBe(dir);
  expect(first.endsWith(".tmp")).toBe(true);
});

test("writes are private, exclusive or atomic", () => {
  const target = join(dir, "data.txt");
  writeNew(target, "one");
  expect(mode(target)).toBe(0o600);
  expect(() => writeNew(target, "two")).toThrow();
  atomicWrite(target, "two");
  expect(readFileSync(target, "utf8")).toBe("two");
  expect(mode(target)).toBe(0o600);
  expect(readdirSync(dir).filter((name) => name.endsWith(".tmp"))).toEqual([]);
});

test("a failed atomic write leaves no temporary file behind", () => {
  const target = join(dir, "occupied");
  createPrivateDir(join(target, "child"));
  expect(() => atomicWrite(target, "x")).toThrow();
  expect(readdirSync(dir).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  expect(mode(target)).toBe(0o700);
});

test("an existing file with the temporary name is not touched", () => {
  const target = join(dir, "busy.json");
  const next = temporaryPath(target).replace(/(\d+)\.tmp$/, (_, n: string) => `${Number(n) + 1}.tmp`);
  writeFileSync(next, "someone else");
  expect(() => atomicWrite(target, "x")).toThrow("EEXIST");
  expect(readFileSync(next, "utf8")).toBe("someone else");
  rmSync(next);
});

test("damaged UTF-8 is an error", () => {
  const path = join(dir, "damaged.json");
  writeFileSync(path, Buffer.from([0x22, 0xff, 0x22]));
  expect(() => readJson(path)).toThrow(path);
  expect(() => readJsonOr(path, null)).toThrow(path);
});

test("JSON reading names the file and only a missing file uses the fallback", () => {
  const missing = join(dir, "missing.json");
  const broken = join(dir, "broken.json");
  writeFileSync(broken, "{");
  expect(() => readJson(missing)).toThrow(missing);
  expect(() => readJson(broken)).toThrow(broken);
  expect(readJsonOr(missing, 7)).toBe(7);
  expect(() => readJsonOr(broken, 7)).toThrow(broken);
  expect(() => readJsonOr(dir, 7)).toThrow(dir);
  writeFileSync(broken, '{"a":1}');
  expect(readJson(broken)).toEqual({ a: 1 });
  expect(readJsonOr(broken, 7)).toEqual({ a: 1 });
});

test("error helpers", () => {
  expect(isNotFound(Object.assign(new Error("x"), { code: "ENOENT" }))).toBe(true);
  expect(isNotFound(new Error("x"))).toBe(false);
  expect(isNotFound({ code: "ENOENT" })).toBe(false);
  expect(errorMessage(new Error("boom"))).toBe("boom");
  expect(errorMessage(3)).toBe("3");
});
