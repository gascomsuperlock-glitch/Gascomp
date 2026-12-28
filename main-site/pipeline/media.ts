// Image mirroring (download, validate, re-encode to WebP) and the content-addressed cache check.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { sha256Hex } from "../lib/hash";
import { errorMessage, isNotFound } from "../lib/io";
import { safeUrl } from "./content";
import { readLimited, type Transport } from "./http";

/** Largest accepted download or cached file, in bytes. */
export const MAX_BYTES = 12_000_000;
export const MAX_PIXELS = 32_000_000;
const MAX_SIDE = 1600;
const WEBP_QUALITY = 85;

/** A property of the source image: the release leaves the image out instead of aborting. */
export type Policy = "over-12-mb" | "over-32-megapixels" | "source-missing";

export class MirrorError extends Error {
  constructor(message: string, readonly policy: Policy | null = null) {
    super(message);
  }
}

const rejected = (policy: Policy): MirrorError =>
  new MirrorError(policy === "source-missing" ? "Image is missing at the source" : "Image too large", policy);

export type Mirrored = { hash: string; bytes: Buffer };

/** Download `url` (after `safeUrl` validation) and re-encode it as a WebP of at most 1600 px. */
export async function mirrorImage(url: string, transport: Transport): Promise<Mirrored> {
  const source = safeUrl(url, true);
  if (source === null) throw new MirrorError("Image source is not allowed");
  return mirrorImageFrom(source, transport);
}

/** The part of `mirrorImage` for a source URL that is already validated. */
export async function mirrorImageFrom(source: string, transport: Transport): Promise<Mirrored> {
  try {
    const response = await transport(source, { timeoutMs: 20_000 });
    const missing = [301, 302, 303, 307, 308, 404, 410].includes(response.status);
    const declared = Number(response.headers.get("content-length") ?? 0);
    if (missing || !response.ok || declared > MAX_BYTES) {
      await response.body?.cancel();
      if (missing) throw rejected("source-missing");
      throw response.ok ? rejected("over-12-mb") : new MirrorError("Image download failed");
    }
    const tooLarge = "Image too large";
    const input = await readLimited(response, MAX_BYTES, tooLarge).catch((error: unknown) => {
      throw errorMessage(error) === tooLarge ? rejected("over-12-mb") : error;
    });
    const bytes = await reencode(input);
    return { hash: sha256Hex(bytes), bytes };
  } catch (error) {
    throw error instanceof MirrorError ? error : new MirrorError(errorMessage(error));
  }
}

const startsWith = (bytes: Buffer, signature: string, offset = 0): boolean =>
  bytes.subarray(offset, offset + signature.length).toString("latin1") === signature;
const isWebp = (bytes: Buffer): boolean => startsWith(bytes, "RIFF") && startsWith(bytes, "WEBP", 8);

/** Only these formats may reach the decoder, which also understands far riskier ones. */
const isRaster = (bytes: Buffer): boolean =>
  startsWith(bytes, "\xff\xd8\xff") || startsWith(bytes, "\x89PNG\r\n\x1a\n") ||
  startsWith(bytes, "GIF87a") || startsWith(bytes, "GIF89a") || isWebp(bytes);

async function reencode(input: Buffer): Promise<Buffer> {
  if (!isRaster(input)) throw new MirrorError("Unsupported raster image");
  // Dimensions come from the header, so an oversized image is refused before decoding it.
  const header = await sharp(input, { limitInputPixels: false }).metadata();
  if (header.width * header.height > MAX_PIXELS) throw rejected("over-32-megapixels");
  const { width, height } = header.autoOrient;
  const image = sharp(input, { failOn: "truncated" }).autoOrient();
  if (width > MAX_SIDE || height > MAX_SIDE) {
    const ratio = Math.min(MAX_SIDE / width, MAX_SIDE / height);
    const scaled = (side: number) => Math.max(Math.round(side * ratio), 1);
    image.resize(scaled(width), scaled(height), { fit: "fill", kernel: "lanczos3" });
  }
  return image.webp({ quality: WEBP_QUALITY }).toBuffer();
}

/** A validated cached WebP. */
export type CachedImage = { filename: string; bytes: Buffer };

/** Whether the RIFF container carries metadata or animation chunks. */
function hasForbiddenChunk(bytes: Buffer): boolean {
  for (let offset = 12; offset + 8 <= bytes.length;) {
    if (["EXIF", "ICCP", "XMP ", "ANIM", "ANMF"].includes(bytes.toString("latin1", offset, offset + 4))) return true;
    const size = bytes.readUInt32LE(offset + 4);
    offset += 8 + size + (size % 2);
  }
  return false;
}

/**
 * The cached image `filename` from `directory` when it passes every check; the image is never
 * re-encoded. A missing file or a failed check is `null`.
 */
export async function cachedImage(directory: string, filename: string | null): Promise<CachedImage | null> {
  if (filename === null || !/^[a-f0-9]{64}\.webp$/.test(filename)) return null;
  let bytes: Buffer;
  try {
    bytes = readFileSync(join(directory, filename));
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
  if (bytes.length < 12 || bytes.length > MAX_BYTES || !isWebp(bytes) ||
    sha256Hex(bytes) !== filename.slice(0, 64) || hasForbiddenChunk(bytes))
    return null;
  try {
    const image = sharp(bytes, { failOn: "truncated" });
    const { width, height } = await image.metadata();
    if (width > MAX_SIDE || height > MAX_SIDE) return null;
    await image.raw().toBuffer();
  } catch {
    return null;
  }
  return { filename, bytes };
}
