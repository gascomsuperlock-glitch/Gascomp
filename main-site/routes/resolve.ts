// Execute the route manifest for one request, as the generated `.htaccess` would.

import type { Header, QueryCond, QueryMode, RouteManifest, Rule } from "./manifest";
import { normalizePath, pcreRegExp, percentDecode } from "./text";

export type Request = {
  /** `Host` header, with or without port. */
  host: string;
  /** Path as sent (percent-encoded), starting with `/`. */
  path: string;
  /** Query string without the leading `?`. */
  query: string;
};

export type Decision =
  /** Send this file (relative to the docroot, no leading slash). */
  | { type: "serve"; file: string; status: number; headers: Header[] }
  /** `location` is the `Location` header: a path for the same site, else an absolute URL. */
  | { type: "redirect"; status: number; location: string; headers: Header[] };

const cache = new Map<string, RegExp | null>();

/** An invalid pattern never matches; `validateManifest` reports it. */
function compile(pattern: string, ignoreCase: boolean): RegExp | null {
  const key = `${ignoreCase ? "i" : "-"}${pattern}`;
  let regex = cache.get(key);
  if (regex === undefined) {
    try {
      regex = pcreRegExp(pattern, ignoreCase);
    } catch {
      regex = null;
    }
    cache.set(key, regex);
  }
  return regex;
}

/** Encode what a URL path cannot carry literally, for text captured from a decoded path. */
function encodeCapture(text: string): string {
  return text.replace(/[^A-Za-z0-9\-._~!$&'()*+,;=:@/]/gu, (character) =>
    Array.from(Buffer.from(character, "utf8"), (byte) => `%${byte.toString(16).toUpperCase().padStart(2, "0")}`).join(""));
}

/** Expand an Apache style template: `$N` reads the rule pattern, `%N` the query condition. */
function expand(template: string, captures: RegExpExecArray, condition: string, encode: boolean): string {
  return template.replace(/\\([\s\S]?)|([$%])([0-9])/g, (_, literal: string | undefined, sign: string, digit: string) => {
    if (literal !== undefined) return literal;
    const value = sign === "$" ? captures[Number(digit)] ?? "" : condition;
    return encode ? encodeCapture(value) : value;
  });
}

function queryPairs(query: string): [key: string, value: string][] {
  return query.split("&").filter(Boolean).map((part) => {
    const equals = part.indexOf("=");
    return equals < 0 ? [part, ""] : [part.slice(0, equals), part.slice(equals + 1)];
  });
}

/** The capture (`%1`, possibly empty) when the condition holds, else null. */
function matchQuery(condition: QueryCond, query: string): string | null {
  const pairs = queryPairs(query);
  const first = (key: string) => pairs.find(([name]) => name === key)?.[1];
  if (condition === "Page") {
    const value = first("page") ?? "";
    return /^[0-9]{1,5}$/.test(value) && Number(value) >= 2 ? String(Number(value)) : null;
  }
  if (condition === "Search") {
    // Only spaces count as blank; the key is compared as sent, so `%71=x` is not `q`.
    const value = first("q");
    return value !== undefined && /[^ ]/.test(percentDecode(value, true)) ? "" : null;
  }
  // Same selection as the page: `p` first, then `page_id`, digits only.
  const value = first("p") ?? first("page_id") ?? "";
  if (!/^[0-9]{1,10}$/.test(value)) return null;
  return condition === "AnyLegacyId" || Number(value) === condition.LegacyId.id ? "" : null;
}

/**
 * Target query first, then the original one. When the original already sets a key of the target,
 * it is dropped entirely: `mod_rewrite` can only do that (`QSD` versus `QSA`).
 */
function mergeQuery(original: string, target: string): string {
  const wanted = new Set(queryPairs(target).map(([key]) => key));
  return original === "" || queryPairs(original).some(([key]) => wanted.has(key)) ? target : `${target}&${original}`;
}

function redirectLocation(target: string, mode: QueryMode, query: string): string {
  if (mode === "Drop") return target;
  if (mode === "Keep") return query === "" ? target : `${target}${target.includes("?") ? "&" : "?"}${query}`;
  const mark = target.indexOf("?");
  const base = mark < 0 ? target : target.slice(0, mark);
  const merged = mergeQuery(query, mark < 0 ? "" : target.slice(mark + 1));
  return merged === "" ? base : `${base}?${merged}`;
}

const lowerAscii = (text: string): string => text.replace(/[A-Z]+/g, (upper) => upper.toLowerCase());

function contentType(manifest: RouteManifest, file: string): string | null {
  const dot = file.lastIndexOf(".");
  if (dot < 0) return null;
  const extension = lowerAscii(file.slice(dot + 1));
  const mime = manifest.mime_types.find((entry) => entry.extension === extension)?.mime;
  if (mime === undefined) return null;
  return mime.startsWith("text/") ? `${mime}; charset=utf-8` : mime;
}

function serve(manifest: RouteManifest, file: string, status: number): Decision {
  const headers = [...manifest.headers];
  const type = status === 200 ? contentType(manifest, file) : "text/html; charset=utf-8";
  if (type !== null) headers.push({ name: "Content-Type", value: type });
  if (status === 200) {
    for (const extra of manifest.path_headers)
      if (`/${file}`.startsWith(extra.prefix)) headers.push(...extra.headers);
  }
  return { type: "serve", file, status, headers };
}

const relative = (path: string): string => path.replace(/^\/+/, "");

function apply(
  manifest: RouteManifest, rule: Rule, captures: RegExpExecArray, condition: string, query: string,
): Decision {
  const { action } = rule;
  if (action === "Gone") return serve(manifest, manifest.error_pages.gone, 410);
  if (action === "NotFound") return serve(manifest, manifest.error_pages.not_found, 404);
  if ("Rewrite" in action)
    return serve(manifest, relative(expand(action.Rewrite.target, captures, condition, false)), 200);
  const { status, target, query: mode } = action.Redirect;
  const location = redirectLocation(expand(target, captures, condition, true), mode, query);
  return { type: "redirect", status, location, headers: [...manifest.headers] };
}

/**
 * Decide one request: rules in manifest order, then the file system, then the 404.
 * `fileExists` receives paths relative to the docroot without a leading slash.
 */
export function resolve(manifest: RouteManifest, request: Request, fileExists: (file: string) => boolean): Decision {
  const host = lowerAscii(request.host.trim()).replace(/:[0-9]+$/, "");
  const path = normalizePath(percentDecode(request.path));
  const query = request.query.replace(/^\?+/, "");

  for (const rule of manifest.rules) {
    if (rule.host !== null && !compile(rule.host, true)?.test(host)) continue;
    const captures = compile(rule.pattern, rule.ignore_case)?.exec(path);
    if (!captures) continue;
    if (rule.unless !== null && compile(rule.unless, rule.ignore_case)?.test(path)) continue;
    const condition = rule.query === null ? "" : matchQuery(rule.query, query);
    if (condition === null) continue;
    if (rule.requires_file !== null && !fileExists(relative(expand(rule.requires_file, captures, condition, false))))
      continue;
    return apply(manifest, rule, captures, condition, query);
  }

  // A directory serves its index.html, anything else must be a file.
  let file = relative(path);
  if (file === "" || file.endsWith("/")) file += "index.html";
  return fileExists(file) ? serve(manifest, file, 200) : serve(manifest, manifest.error_pages.not_found, 404);
}
