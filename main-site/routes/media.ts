// Build-time redirects for legacy WordPress uploads, with the two-step size-suffix fallback.

import { compareUtf8, sortedEntries, sortedStrings } from "../lib/order";

const PREFIX = "/wp-content/uploads/";

export type LegacyRule = {
  /** Anchored regular expression over the request path. */
  pattern: string;
  /** Local target, `/main-media/<sha256>.webp`. */
  target: string;
};

export const isLocalMedia = (path: string): boolean => /^\/main-media\/[0-9a-f]{64}\.webp$/.test(path);

function decode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

/** Canonical spelling of an upload path, or null for paths that name no upload. */
function normalize(path: string): string | null {
  if (!path.startsWith(PREFIX)) return null;
  const parts: string[] = [];
  for (const raw of path.slice(PREFIX.length).split("/")) {
    const part = decode(raw);
    if (part === null || part === "" || part === "." || part === ".." || /[/\\\0]/.test(part)) return null;
    parts.push(encodeURIComponent(part.toWellFormed()).replace(/%(?:40|2C|2B|26|3D|3A|24|3B)/g, decodeURIComponent));
  }
  return PREFIX + parts.join("/");
}

function pathname(source: string): string | null {
  try {
    return new URL(source).pathname;
  } catch {
    return null;
  }
}

/** Media by source path; source hosts are not restricted. */
function lookup(media: Readonly<Record<string, string>>): Map<string, string> {
  const entries = new Map<string, string>();
  for (const [source, target] of sortedEntries(media)) {
    const path = pathname(source);
    if (path !== null) entries.set(path, target);
  }
  return entries;
}

function splitExtension(path: string): { stem: string; extension: string } | null {
  const match = /^([\s\S]*)(\.[A-Za-z0-9]+)$/.exec(path);
  return match ? { stem: match[1]!, extension: match[2]! } : null;
}

/** Split off a trailing `-scaled` or `-<w>x<h>`: the path without it and the token. */
function splitSize(path: string): { base: string; token: string } | null {
  const file = splitExtension(path);
  const match = file && /^([\s\S]*)-(scaled|[0-9]{1,5}x[0-9]{1,5})$/.exec(file.stem);
  return match ? { base: match[1]! + file.extension, token: match[2]! } : null;
}

/** The local target of one request path, or null: what the generated rules must agree with (see the tests). */
export function resolveLegacyUpload(path: string, media: Readonly<Record<string, string>>): string | null {
  let candidate = normalize(path);
  const entries = lookup(media);
  for (let step = 0; candidate !== null && step <= 2; step++) {
    const target = entries.get(candidate);
    if (target) return target;
    candidate = splitSize(candidate)?.base ?? null;
  }
  return null;
}

const escape = (character: string): string => character.replace(/[\\.^$|?*+()[\]{}]/, "\\$&");

/** The percent-encoded spelling of a character, in either hex case. */
const encoded = (character: string): string =>
  Array.from(Buffer.from(character, "utf8"), (byte) => {
    const hex = byte.toString(16).toUpperCase().padStart(2, "0");
    return `%${hex.replace(/[A-F]/g, (digit) => `[${digit.toLowerCase()}${digit}]`)}`;
  }).join("");

function character(value: string): string {
  if (value === "/") return "/";
  // A literal percent is only valid after encoding; raw ?/# are not request-path characters.
  if (value === "%" || value === "?" || value === "#") return encoded(value);
  return `(?:${escape(value)}|${encoded(value)})`;
}

const literal = (value: string): string => Array.from(value, character).join("");

const alternatives = (items: string[]): string => items.length === 1 ? items[0]! : `(?:${items.join("|")})`;

const DIGIT = "(?:[0-9]|%3[0-9])";

/**
 * Match a fixed-length template (`D` is any digit) except the excluded words. Each branch
 * diverges from an excluded word, so no look-around is needed.
 */
function subtract(template: string, excluded: string[]): string | null {
  if (excluded.length === 0) return Array.from(template, (c) => c === "D" ? DIGIT : character(c)).join("");
  const head = template[0];
  if (head === undefined) return null;
  const branches: string[] = [];
  for (const value of head === "D" ? "0123456789" : head) {
    const remaining = excluded.filter((word) => word[0] === value).map((word) => word.slice(1));
    const rest = subtract(template.slice(1), remaining);
    if (rest !== null) branches.push(character(value) + rest);
  }
  return branches.length === 0 ? null : alternatives(branches);
}

/** Any size token that is not excluded. */
function tokensExcept(excluded: ReadonlySet<string>): string {
  if (excluded.size === 0) return `(?:${DIGIT}{1,5}${character("x")}${DIGIT}{1,5}|${literal("scaled")})`;
  const branches = excluded.has("scaled") ? [] : [literal("scaled")];
  const words = sortedStrings(excluded);
  for (let width = 1; width <= 5; width++) {
    for (let height = 1; height <= 5; height++) {
      const template = `${"D".repeat(width)}x${"D".repeat(height)}`;
      const branch = subtract(template, words.filter((word) => word.length === template.length && word[width] === "x"));
      if (branch !== null) branches.push(branch);
    }
  }
  return alternatives(branches);
}

/** Size suffixes that lead to `path` because no other mapped file claims them first. */
function suffixPattern(path: string, others: Iterable<string>): string {
  const first = new Set<string>();
  const second = new Map<string, Set<string>>();
  for (const other of others) {
    const own = other === path ? null : splitSize(other);
    if (!own) continue;
    if (own.base === path) {
      first.add(own.token);
      continue;
    }
    const parent = splitSize(own.base);
    if (parent?.base !== path) continue;
    let tokens = second.get(parent.token);
    if (!tokens) second.set(parent.token, tokens = new Set());
    tokens.add(own.token);
  }
  const dash = character("-");
  const any = tokensExcept(new Set());
  const suffixes = [`${dash}${tokensExcept(new Set([...first, ...second.keys()]))}(?:${dash}${any})?`];
  for (const [token, blocked] of [...second].sort(([a], [b]) => compareUtf8(a, b))) {
    if (!first.has(token)) suffixes.push(`${dash}${literal(token)}(?:${dash}${tokensExcept(blocked)})?`);
  }
  return alternatives(suffixes);
}

/** Rules for every mapped upload in `release.media` (source URL to local path), in a stable order. */
export function legacyUploadRules(media: Readonly<Record<string, string>>): LegacyRule[] {
  const entries = lookup(media);
  return sortedEntries(media).flatMap(([source, target]) => {
    const path = pathname(source);
    const decoded = path === null ? null : decode(path);
    // Invalid or unreachable mappings cannot produce a redirect.
    if (path === null || decoded === null || !isLocalMedia(target) || normalize(path) !== path
      || entries.get(path) !== target) return [];
    const tail = decoded.slice(PREFIX.length);
    const file = splitExtension(tail);
    const body = file
      ? `${literal(file.stem)}(?:${suffixPattern(path, entries.keys())})?${literal(file.extension)}`
      : literal(tail);
    return [{ pattern: `^${PREFIX}${body}$`, target }];
  });
}
