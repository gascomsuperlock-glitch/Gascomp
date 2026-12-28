// Digests that bind review and approval files to the exact content they were made for.

import { sha256Hex } from "../lib/hash";

/**
 * `<kind>-<id>`, the identity of a record in review files. Larger ids lose digits when parsed, so
 * two records could share one decision.
 */
export function recordKey({ kind, id }: { kind?: unknown; id?: unknown }): string {
  if (typeof id === "number" && !Number.isSafeInteger(id)) throw new Error("Record id is not a safe integer");
  return `${kind}-${id}`;
}

/** SHA-256 of the compact JSON of the record, keys in the order stored in the snapshot. */
export const recordDigest = (record: unknown): string => sha256Hex(JSON.stringify(record));

/** SHA-256 of the exact bytes of `review.json`. */
export const reviewDigest = (bytes: string | Uint8Array): string => sha256Hex(bytes);
