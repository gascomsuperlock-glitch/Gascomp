import { expect, test } from "bun:test";
import { escapeRegex, normalizePath, pcreRegExp, percentDecode } from "./text";

test("percent decoding keeps invalid sequences and replaces bytes that are not UTF-8", () => {
  expect(percentDecode("a%20b%2Fc")).toBe("a b/c");
  expect(percentDecode("%zz%2%")).toBe("%zz%2%");
  expect(percentDecode("%FF")).toBe("\uFFFD");
  expect(percentDecode("%EF%BB%BF")).toBe("\uFEFF");
  expect(percentDecode("a+b")).toBe("a+b");
  expect(percentDecode("a+b%2B", true)).toBe("a b+");
});

test("paths are normalized and clamped at the root", () => {
  for (const [path, normal] of [
    ["", "/"], ["/", "/"], ["//a///b", "/a/b"], ["/a/../_p/x", "/_p/x"], ["/./x/", "/x/"], ["/../..", "/"],
    ["/a/b/..", "/a/"], ["/a/.", "/a/"],
  ]) expect(normalizePath(path!)).toBe(normal!);
});

test("escaped text matches itself, and a dot excludes only the line feed", () => {
  const text = String.raw`a.b+c(d)[e]{f}^$|?*\-#`;
  expect(pcreRegExp(`^${escapeRegex(text)}$`, false).test(text)).toBe(true);
  expect(pcreRegExp("^.$", false).test("\r")).toBe(true);
  expect(pcreRegExp("^.$", false).test("\n")).toBe(false);
  expect(pcreRegExp(String.raw`^[.]\.$`, false).test("..")).toBe(true);
});
