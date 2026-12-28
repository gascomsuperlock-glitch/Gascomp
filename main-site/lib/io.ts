// File helpers: JSON reading and atomic writes of private (0600) files.

import { closeSync, constants, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

let counter = 0;

/** A unique temporary file name next to the destination. */
export const temporaryPath = (target: string): string =>
  join(dirname(target), `.${basename(target)}-${process.pid}-${counter++}.tmp`);

/**
 * Create a new file (fails when it exists) with mode 0600 and flush it to disk. After a failed
 * write the partial file is removed; a file that existed before is never touched.
 */
export function writeNew(path: string, bytes: string | Uint8Array): void {
  const file = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
  try {
    writeFileSync(file, bytes);
    fsyncSync(file);
  } catch (error) {
    rmSync(path, { force: true });
    throw error;
  } finally {
    closeSync(file);
  }
}

/** Write through a temporary sibling, so a reader never sees a partial file. Mode 0600. */
export function atomicWrite(target: string, bytes: string | Uint8Array): void {
  const temporary = temporaryPath(target);
  writeNew(temporary, bytes);
  try {
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

/** Create a directory and its missing parents with mode 0700. */
export const createPrivateDir = (path: string): void => {
  mkdirSync(path, { recursive: true, mode: 0o700 });
};

export const isNotFound = (error: unknown): boolean =>
  error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT";

export const errorMessage = (error: unknown): string => error instanceof Error ? error.message : String(error);

/** Decode UTF-8 strictly: damaged text is an error, never replacement characters. */
export const decodeUtf8 = (bytes: Uint8Array): string =>
  new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);

/** Read and parse a JSON file; errors name the file. */
export function readJson(path: string): unknown {
  try {
    return JSON.parse(decodeUtf8(readFileSync(path)));
  } catch (error) {
    throw new Error(`${path}: ${errorMessage(error)}`);
  }
}

/** Like `readJson`, but a missing file gives `fallback`. */
export function readJsonOr(path: string, fallback: unknown): unknown {
  return existsSync(path) ? readJson(path) : fallback;
}
