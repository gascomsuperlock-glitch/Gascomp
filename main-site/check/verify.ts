// Compare a built tree with a reference tree: same set of files, same bytes.

import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

export type TreeDiff = { files: number; missing: string[]; extra: string[]; changed: string[] };

/** Every file below `root`, as slash-separated relative paths. Builds contain no links. */
export function listFiles(root: string): string[] {
  const entries = readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) => !entry.isDirectory());
  const odd = entries.find((entry) => !entry.isFile());
  if (odd) throw new Error(`${join(odd.parentPath, odd.name)} is not a regular file`);
  return entries
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .sort();
}

export function compareTrees(reference: string, actual: string): TreeDiff {
  const expected = listFiles(reference);
  const found = new Set(listFiles(actual));
  const wanted = new Set(expected);
  return {
    files: expected.length,
    missing: expected.filter((path) => !found.has(path)),
    extra: [...found].filter((path) => !wanted.has(path)),
    changed: expected.filter((path) => found.has(path) &&
      !readFileSync(join(reference, path)).equals(readFileSync(join(actual, path)))),
  };
}

export const isSame = (diff: TreeDiff): boolean =>
  diff.files > 0 && diff.missing.length + diff.extra.length + diff.changed.length === 0;

/** Readable summary; for each changed text file, the surroundings of the first difference. */
export function describeDiff(diff: TreeDiff, reference: string, actual: string, limit = 5): string {
  const lines = [`${diff.files} reference files: ${diff.missing.length} missing, ${diff.extra.length} extra, ${diff.changed.length} changed`];
  for (const path of diff.missing.slice(0, limit)) lines.push(`missing ${path}`);
  for (const path of diff.extra.slice(0, limit)) lines.push(`extra ${path}`);
  for (const path of diff.changed.slice(0, limit)) {
    const [a, b] = [readFileSync(join(reference, path), "utf8"), readFileSync(join(actual, path), "utf8")];
    let at = 0;
    while (at < a.length && a[at] === b[at]) at++;
    const near = (text: string) => JSON.stringify(text.slice(Math.max(0, at - 60), at + 100));
    lines.push(`changed ${path} at ${at}`, `  reference ${near(a)}`, `  actual    ${near(b)}`);
  }
  return lines.join("\n");
}
