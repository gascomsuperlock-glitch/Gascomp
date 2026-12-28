import { expect, test } from "bun:test";
import { compareUtf8, sortedEntries, sortedStrings } from "./order";

test("strings are ordered by UTF-8 bytes, not UTF-16 units", () => {
  // U+FF21 sorts after the surrogate pair of U+1F600 in UTF-16, but before it in UTF-8.
  expect(sortedStrings(["\u{1f600}", "\uff21", "a", "Z", "ab"])).toEqual(["Z", "a", "ab", "\uff21", "\u{1f600}"]);
  expect(compareUtf8("a", "a")).toBe(0);
  expect(compareUtf8("a", "ab")).toBeLessThan(0);
});

test("sortedEntries orders keys without touching the input", () => {
  const value = { b: 2, "10": 1, "9": 3, a: 4 };
  expect(sortedEntries(value).map(([key]) => key)).toEqual(["10", "9", "a", "b"]);
  expect(Object.keys(value)).toEqual(["9", "10", "b", "a"]);
});
