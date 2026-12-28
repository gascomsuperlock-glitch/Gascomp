// Ordering helpers. Object keys and string sets are always emitted in UTF-8 byte order, which
// differs from the default JavaScript (UTF-16) order for characters outside the BMP.

export function compareUtf8(a: string, b: string): number {
  return a === b ? 0 : Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

/** Own entries of a plain object, keys in UTF-8 byte order. */
export function sortedEntries<T>(value: Readonly<Record<string, T>>): [string, T][] {
  return Object.entries(value).sort(([a], [b]) => compareUtf8(a, b));
}

export function sortedStrings(values: Iterable<string>): string[] {
  return [...values].sort(compareUtf8);
}
