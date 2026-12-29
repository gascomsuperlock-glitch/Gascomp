// Large request bodies are cut off on the way to the host, so files travel in small parts that can
// be sent again one by one. The submission itself then only names the uploaded parts.
export const PART_BYTES = 1024 * 1024;
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
export const MAX_PARTS = Math.ceil(MAX_UPLOAD_BYTES / PART_BYTES);
export const UPLOAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const PREFIX = "uploaded-file:";

export type UploadReference = { id: string; name: string; type: string; size: number };

export const partCount = (size: number) => Math.ceil(size / PART_BYTES);

export function encodeReference({ id, name, type, size }: UploadReference) {
  return PREFIX + JSON.stringify({ id, name, type, size });
}

// Returns null for ordinary text and throws for a damaged reference.
export function decodeReference(value: FormDataEntryValue): UploadReference | null {
  if (typeof value !== "string" || !value.startsWith(PREFIX)) return null;
  const { id, name, type, size } = JSON.parse(value.slice(PREFIX.length)) as Record<string, unknown>;
  if (typeof id !== "string" || !UPLOAD_ID.test(id)
    || typeof name !== "string" || name.length > 1000
    || typeof type !== "string" || type.length > 200
    || typeof size !== "number" || !Number.isSafeInteger(size) || size < 1 || size > MAX_UPLOAD_BYTES) throw new Error("Invalid upload reference.");
  return { id, name, type, size };
}
