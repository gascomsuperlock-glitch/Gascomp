import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { compareTrees, describeDiff, isSame, listFiles } from "./verify";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "check-verify-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function tree(name: string, files: Record<string, string>): string {
  const root = join(dir, name);
  mkdirSync(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

describe("compareTrees", () => {
  test("lists files as sorted slash paths and refuses links", () => {
    const root = tree("a", { "b/c.txt": "1", "a.txt": "2" });
    expect(listFiles(root)).toEqual(["a.txt", "b/c.txt"]);
    symlinkSync("a.txt", join(root, "link"));
    expect(() => listFiles(root)).toThrow("not a regular file");
  });

  test("equal trees are the same", () => {
    const files = { "index.html": "x", "a/index.html": "y" };
    expect(isSame(compareTrees(tree("a", files), tree("b", files)))).toBe(true);
  });

  test("reports missing, extra and changed files with context", () => {
    const reference = tree("a", { "same": "s", "gone": "g", "page.html": "<h1>one</h1>" });
    const actual = tree("b", { "same": "s", "new": "n", "page.html": "<h1>two</h1>" });
    const diff = compareTrees(reference, actual);
    expect(diff).toEqual({ files: 3, missing: ["gone"], extra: ["new"], changed: ["page.html"] });
    expect(isSame(diff)).toBe(false);
    const text = describeDiff(diff, reference, actual);
    expect(text).toContain("3 reference files: 1 missing, 1 extra, 1 changed");
    expect(text).toContain("changed page.html at 4");
  });

  test("an empty reference never passes", () => {
    expect(isSame(compareTrees(tree("a", {}), tree("b", {})))).toBe(false);
  });
});
