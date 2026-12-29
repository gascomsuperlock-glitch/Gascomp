import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, open, readdir, readFile, realpath, rename, rm, rmdir, stat, unlink, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

// Hostinger replaces hbuilds and public_html on every deployment, and public_html is served publicly.
const UNSAFE_FOLDER = /(^|\/)(hbuilds|public_html)(\/|$)/;
const KEY_PART = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";

function configuredRoot() {
  const value = process.env.GASCOMP_FILES_DIR?.trim() ?? "";
  if (!value || !path.isAbsolute(value)) throw new Error("Private file storage is not configured.");
  return path.resolve(value);
}

function assertSafeRoot(root: string) {
  const app = process.cwd();
  if (UNSAFE_FOLDER.test(root) || root === app || root.startsWith(app + path.sep)) throw new Error("Private file storage must be outside the deployed app.");
}

async function openRoot() {
  const root = configuredRoot();
  assertSafeRoot(root);
  await mkdir(root, { recursive: true, mode: 0o700 });
  // A symlink must not lead back into a replaced or public folder.
  const actual = await realpath(root);
  assertSafeRoot(actual);
  return actual;
}

let survived = false;
let marked = false;
// Each build leaves one marker. Finding a marker from another build proves that this folder outlives
// a deployment, which cannot be checked from inside a single one.
export async function filesSurvivedDeployment() {
  if (survived || process.env.NODE_ENV !== "production") return true;
  const folder = path.join(await openRoot(), ".deployments");
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const build = (await readFile(path.join(process.cwd(), ".next", "BUILD_ID"), "utf8")).trim();
  if (!/^[\w-]+$/.test(build)) throw new Error("The build ID is invalid.");
  const markers = await readdir(folder);
  survived = markers.some((name) => name !== build);
  // Only once per process: after a wipe, the old process must not leave a marker for the next build.
  if (!marked && !markers.includes(build)) {
    await writeFile(path.join(folder, build), "", { mode: 0o600 });
    console.info(survived ? "Private files survived a deployment; public forms are open." : "Private file marker saved; public forms open after the next deployment.");
  }
  marked = true;
  return survived;
}

function resolveKey(root: string, key: string) {
  const parts = key.split("/");
  if (parts.length < 2 || parts.some((part) => !KEY_PART.test(part))) throw new Error("Invalid private file key.");
  return path.join(root, ...parts);
}

// The file appears under its key only when it is complete and flushed to disk.
export async function writePrivateFile(key: string, file: Blob) {
  const target = resolveKey(await openRoot(), key);
  const folder = path.dirname(target);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const temporary = path.join(folder, `.${randomUUID()}.tmp`);
  try {
    const handle = await open(temporary, "wx", 0o600);
    try {
      await writeFile(handle, file.stream() as unknown as AsyncIterable<Uint8Array>);
      await handle.sync();
      if ((await handle.stat()).size !== file.size) throw new Error("The private file was not written completely.");
    } finally { await handle.close(); }
    await rename(temporary, target);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
}

export async function removePrivateFiles(keys: string[]) {
  if (!keys.length) return;
  const root = await openRoot();
  for (const key of keys) {
    const target = resolveKey(root, key);
    try { await unlink(target); } catch (error) { if (!missing(error)) throw error; }
    await rmdir(path.dirname(target)).catch(() => {});
  }
}

// Returns null when the file is missing. A size mismatch means damaged evidence, so it fails instead.
export async function readPrivateFile(key: string, size: number, range: { start: number; end: number } | null, signal: AbortSignal): Promise<ReadableStream<Uint8Array> | null> {
  const target = resolveKey(await openRoot(), key);
  let handle;
  try { handle = await open(target, "r"); } catch (error) { if (missing(error)) return null; throw error; }
  try {
    if ((await handle.stat()).size !== size) throw new Error("The private file size does not match its record.");
    return Readable.toWeb(handle.createReadStream({ ...(range ?? {}), signal })) as ReadableStream<Uint8Array>;
  } catch (error) {
    await handle.close().catch(() => {});
    throw error;
  }
}

// For small temporary files that are read whole. Returns null when the file is missing.
export async function readPrivateBytes(key: string) {
  try { return await readFile(resolveKey(await openRoot(), key)); }
  catch (error) { if (missing(error)) return null; throw error; }
}

// Returns null when the file is missing.
export async function privateFileInfo(key: string) {
  try {
    const info = await stat(resolveKey(await openRoot(), key));
    return info.isFile() ? { size: info.size, changedAt: info.mtimeMs } : null;
  } catch (error) { if (missing(error)) return null; throw error; }
}

// Marks files as changed now, which postpones their removal as unused files.
export async function touchPrivateFiles(keys: string[]) {
  const root = await openRoot();
  const now = new Date();
  for (const key of keys) {
    try { await utimes(resolveKey(root, key), now, now); } catch (error) { if (!missing(error)) throw error; }
  }
}

// Lists every complete file below `parent`, with keys that the other functions accept.
export async function listPrivateFiles(parent: string) {
  if (!KEY_PART.test(parent)) throw new Error("Invalid private folder.");
  const root = await openRoot();
  const files: { key: string; changedAt: number }[] = [];
  let entries;
  try { entries = await readdir(path.join(root, parent), { recursive: true, withFileTypes: true }); } catch (error) { if (missing(error)) return files; throw error; }
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const key = path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join("/");
    if (!key.split("/").every((part) => KEY_PART.test(part))) continue; // A file that is still being written.
    const info = await privateFileInfo(key);
    if (info) files.push({ key, changedAt: info.changedAt });
  }
  return files;
}

// Lists the folders directly inside `parent` with the sizes of their files.
export async function listPrivateFolders(parent: string) {
  if (!KEY_PART.test(parent)) throw new Error("Invalid private folder.");
  const root = path.join(await openRoot(), parent);
  const folders: { name: string; createdAt: number; changedAt: number; sizes: number[] }[] = [];
  let entries;
  try { entries = await readdir(root, { withFileTypes: true }); } catch (error) { if (missing(error)) return folders; throw error; }
  for (const entry of entries) {
    const { name } = entry;
    if (!entry.isDirectory() || !KEY_PART.test(name)) continue; // Not created by this app.
    const folder = path.join(root, name);
    try {
      const { birthtimeMs, mtimeMs } = await stat(folder);
      const files = await readdir(folder);
      const sizes = await Promise.all(files.map(async (file) => (await stat(path.join(folder, file))).size));
      folders.push({ name, createdAt: birthtimeMs || mtimeMs, changedAt: mtimeMs, sizes });
    } catch (error) { if (!missing(error)) throw error; } // Finished uploads disappear meanwhile.
  }
  return folders;
}

// Deletes one folder with everything in it. Only for temporary files.
export async function removePrivateFolder(parent: string, name: string) {
  await rm(resolveKey(await openRoot(), `${parent}/${name}`), { recursive: true, force: true });
}
