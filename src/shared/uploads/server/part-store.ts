import "server-only";
import { listPrivateFolders, readPrivateBytes, removePrivateFiles, removePrivateFolder, writePrivateFile } from "@/shared/storage/private-files";
import { partCount, PART_BYTES, type UploadReference } from "../part-policy";

const FOLDER = "uploads";
// Anyone can send parts, so unfinished uploads must never fill the disk.
const ABANDONED_AFTER = 2 * 60 * 60_000;
const MAX_PENDING_BYTES = 1024 * 1024 * 1024;
const BYTES_AFTER_EVICTION = MAX_PENDING_BYTES * 0.75;
const MIN_COST = 64 * 1024; // Tiny parts still use a file and a folder.
const RECOUNT_AFTER = 60_000;
const cost = (size: number) => Math.max(size, MIN_COST);
const partKey = (id: string, index: number) => `${FOLDER}/${id}/${index}.part`;

let pending = { bytes: 0, countedAt: 0 };
let tidying: Promise<void> | null = null;
let cleanup: ReturnType<typeof setTimeout> | null = null;

// When the space is used up, the uploads that started first give way. Refusing new ones instead
// would let a few old uploads, kept alive on purpose, block every customer. Whoever loses an upload
// is asked for it again on submission.
async function tidy(incoming: number) {
  const now = Date.now();
  const kept: { name: string; createdAt: number; bytes: number }[] = [];
  for (const { name, createdAt, changedAt, sizes } of await listPrivateFolders(FOLDER)) {
    if (changedAt < now - ABANDONED_AFTER) await removePrivateFolder(FOLDER, name);
    else kept.push({ name, createdAt, bytes: sizes.reduce((total, size) => total + cost(size), 0) });
  }
  let bytes = kept.reduce((total, folder) => total + folder.bytes, 0);
  if (bytes + incoming > MAX_PENDING_BYTES) {
    kept.sort((a, b) => a.createdAt - b.createdAt);
    let evicted = 0;
    while (bytes > BYTES_AFTER_EVICTION && evicted < kept.length) {
      await removePrivateFolder(FOLDER, kept[evicted].name);
      bytes -= kept[evicted++].bytes;
    }
    console.warn("Unfinished uploads used all their space; the oldest were deleted.", { evicted, kept: kept.length - evicted });
  }
  pending = { bytes, countedAt: now };
}

// Abandoned evidence is private, so it also goes away when nobody uploads anything afterwards.
function scheduleCleanup() {
  cleanup ??= setTimeout(() => { cleanup = null; void cleanUp(); }, ABANDONED_AFTER + RECOUNT_AFTER);
  cleanup.unref?.();
}

async function cleanUp() {
  try { await tidy(0); if (pending.bytes) scheduleCleanup(); }
  catch { console.error("Unfinished uploads could not be cleaned up."); scheduleCleanup(); }
}

let started = false;
// Continues the cleanup after a restart. The form pages call this, since they are opened first.
export function startUploadCleanup() {
  if (started) return;
  started = true;
  void cleanUp();
}

// Sending the same part again replaces it.
export async function savePart(id: string, index: number, body: Blob) {
  const size = cost(body.size);
  if (Date.now() - pending.countedAt > RECOUNT_AFTER || pending.bytes + size > MAX_PENDING_BYTES) {
    await (tidying ??= tidy(size).finally(() => { tidying = null; }));
  }
  pending.bytes += size;
  await writePrivateFile(partKey(id, index), body);
  scheduleCleanup();
}

// Returns null when a part is missing or incomplete, so the browser must send the file again.
export async function readUpload({ id, name, type, size }: UploadReference) {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let index = 0; index < partCount(size); index++) {
    const part = await readPrivateBytes(partKey(id, index));
    if (part?.byteLength !== Math.min(PART_BYTES, size - index * PART_BYTES)) return null;
    parts.push(part);
  }
  return new File(parts, name, { type });
}

export function removeUpload({ id, size }: UploadReference) {
  return removePrivateFiles(Array.from({ length: partCount(size) }, (_, index) => partKey(id, index)));
}
