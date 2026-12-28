// Render the route manifest as the `.htaccess` of the static docroot.
//
// Only directives that shared LiteSpeed/Apache hosting commonly offers are used. Not proven on
// the real host yet: `DirectorySlash Off`, `R=404` and `G` with their `ErrorDocument`, headers
// with `env=`, back-references in `-f` tests, `GS_INTERNAL` across the internal rewrite and
// `QSD`. Apache may answer 403 instead of 410 for `.ht*` requests.

import { type QueryCond, type QueryMode, type RouteManifest, type Rule, SECTION_TITLES, type Section } from "./manifest";

/** Quote an argument when it is empty or contains whitespace or quotes. */
function argument(text: string): string {
  // A line break would start a new directive.
  if (/\p{Cc}/u.test(text)) throw new Error(`Control character in a routing rule: ${JSON.stringify(text)}`);
  if (text !== "" && !/[\p{White_Space}"]/u.test(text)) return text;
  return `"${text.replace(/[\\"]/g, "\\$&")}"`;
}

/**
 * Per-directory rules see the path without its leading slash (and, with repeated slashes,
 * possibly one more), so `^/` becomes `^` and `^/+` becomes `^/*`.
 */
function directoryPattern(pattern: string): string {
  if (pattern.startsWith("^/+")) return `^/*${pattern.slice(3)}`;
  return pattern.startsWith("^/") ? `^${pattern.slice(2)}` : pattern;
}

/** Host regex with the optional `:port` Apache keeps in `HTTP_HOST`. */
const hostPattern = (pattern: string): string =>
  pattern.endsWith("$") ? `${pattern.slice(0, -1)}(?::[0-9]+)?$` : pattern;

/** Query tokens (between `&`) whose key is not `key`; written without look-around. */
function otherKeyToken(key: string): string {
  const alternatives: string[] = [];
  for (let i = 0; i < key.length; i++) {
    const head = key.slice(0, i);
    alternatives.push(`${head}[^&${key[i]}][^&]*`);
    if (i > 0) alternatives.push(head);
  }
  alternatives.push(`${key}[^&=][^&]*`);
  return `(?:${alternatives.join("|")})?`;
}

/** Skip every token before the first `key=` and then require `rest`. */
const firstValue = (key: string, rest: string): string => `^(?:${otherKeyToken(key)}&)*${key}=${rest}`;

const queryCondition = (pattern: string): string => `RewriteCond %{QUERY_STRING} ${argument(pattern)}`;

/**
 * Each alternative is a list of `RewriteCond` lines. `mod_rewrite` cannot OR groups of lines,
 * so the rule is repeated once per alternative.
 */
function queryAlternatives(condition: QueryCond): string[][] {
  if (condition === "Page") {
    return [[
      queryCondition(firstValue("page", "([0-9]{1,5})(?:&|$)")),
      // The number must be at least 2; `%1` becomes the number without leading zeros.
      "RewriteCond %1 ^0*([2-9]|[1-9][0-9]+)$",
    ]];
  }
  if (condition === "Search")
    return [[queryCondition(firstValue("q", String.raw`(?:\+|%20)*(?:[^&+%]|%[^2]|%2[^0]|%2?$)`))]];
  let value = "[0-9]{1,10}(?:&|$)";
  if (condition !== "AnyLegacyId") {
    // Leading zeros count towards the ten digits.
    const id = String(condition.LegacyId.id);
    if (id.length > 10) return [];
    value = `0{0,${10 - id.length}}${id}(?:&|$)`;
  }
  // `p` wins; `page_id` is only read when no `p` key exists.
  return [
    [queryCondition(firstValue("p", value))],
    [queryCondition("!(?:^|&)p(?:=|&|$)"), queryCondition(firstValue("page_id", value))],
  ];
}

function emitRule(lines: string[], rule: Rule): void {
  const head: string[] = [];
  if (rule.host !== null) head.push(`RewriteCond %{HTTP_HOST} ${argument(hostPattern(rule.host))} [NC]`);
  if (rule.direct) {
    // Internal rewrites set GS_INTERNAL (Apache renames it REDIRECT_GS_INTERNAL on the next
    // pass). A client cannot set either, however it spells the request line.
    head.push("RewriteCond %{ENV:GS_INTERNAL} ^$", "RewriteCond %{ENV:REDIRECT_GS_INTERNAL} ^$");
  }
  if (rule.unless !== null)
    head.push(`RewriteCond %{REQUEST_URI} ${argument(`!${rule.unless}`)}${rule.ignore_case ? " [NC]" : ""}`);
  // `%1` is the capture of the query condition above, `$1` of the rule pattern.
  const fileCondition = rule.requires_file === null ? []
    : [`RewriteCond %{DOCUMENT_ROOT}/${argument(rule.requires_file.replace(/^\/+/, ""))} -f`];
  const pattern = argument(directoryPattern(rule.pattern));
  const noCase = rule.ignore_case ? ",NC" : "";
  const { action } = rule;

  // Each variant is an extra condition with the query mode that goes with it.
  let variants: { extra: string[]; mode: QueryMode | null }[] = [{ extra: [], mode: null }];
  if (typeof action === "object" && "Redirect" in action && action.Redirect.query === "Merge") {
    const { target } = action.Redirect;
    const own = target.includes("?") ? target.slice(target.indexOf("?") + 1) : "";
    const keys = own.split("&").map((pair) => pair.split("=")[0]!).filter(Boolean);
    variants = [
      { extra: [queryCondition(`(?:^|&)(?:${keys.join("|")})(?:=|&|$)`)], mode: "Drop" },
      { extra: [], mode: "Merge" },
    ];
  }

  for (const alternative of rule.query === null ? [[]] : queryAlternatives(rule.query)) {
    for (const { extra, mode } of variants) {
      lines.push(...head, ...extra, ...alternative, ...fileCondition);
      if (action === "Gone") lines.push(`RewriteRule ${pattern} - [G${noCase}]`);
      else if (action === "NotFound") lines.push(`RewriteRule ${pattern} - [R=404,L${noCase}]`);
      else if ("Rewrite" in action)
        lines.push(`RewriteRule ${pattern} ${argument(action.Rewrite.target)} [L,QSD,E=GS_INTERNAL:1${noCase}]`);
      else {
        const { status, target, query } = action.Redirect;
        const effective = mode ?? query;
        let flags = `R=${status},L`;
        if (effective === "Drop") flags += ",QSD";
        if (effective === "Merge") flags += ",QSA";
        // Without NE Apache would escape the literal percent signs again.
        if (target.includes("\\%")) flags += ",NE";
        lines.push(`RewriteRule ${pattern} ${argument(target)} [${flags}${noCase}]`);
      }
    }
  }
}

export function toHtaccess(manifest: RouteManifest): string {
  const lines = [
    "# Generated by gs-routes from the route manifest. Do not edit by hand.",
    "",
    "# --- Server behaviour ---",
    "Options -Indexes -MultiViews",
    "DirectoryIndex index.html",
    "# Our own rules add the trailing slash with a 308, not mod_dir.",
    "DirectorySlash Off",
    "AddDefaultCharset utf-8",
    ...manifest.mime_types.map((mime) => `AddType ${mime.mime} .${mime.extension}`),
    `ErrorDocument 404 /${manifest.error_pages.not_found}`,
    `ErrorDocument 410 /${manifest.error_pages.gone}`,
    "",
    "# --- Headers on every answer ---",
    ...manifest.headers.map((header) => `Header always set ${header.name} ${argument(header.value)}`),
  ];
  if (manifest.path_headers.length > 0) {
    lines.push("", "# --- Headers for existing files below a prefix (flag set by a rewrite rule) ---");
    manifest.path_headers.forEach((extra, index) => {
      for (const header of extra.headers)
        lines.push(`Header always set ${header.name} ${argument(header.value)} env=GS_PATH_HEADERS_${index}`);
    });
  }
  lines.push("", "# --- Rewrite rules, evaluated in this order ---", "RewriteEngine On");
  manifest.path_headers.forEach((extra, index) => {
    lines.push(
      "RewriteCond %{DOCUMENT_ROOT}%{REQUEST_URI} -f",
      `RewriteRule ${argument(directoryPattern(`^${extra.prefix}`))} - [E=GS_PATH_HEADERS_${index}:1]`,
    );
  });
  let section: Section | null = null;
  for (const rule of manifest.rules) {
    if (rule.section !== section) {
      section = rule.section;
      lines.push("", `# ${SECTION_TITLES[section]}`);
    }
    emitRule(lines, rule);
  }
  return `${lines.join("\n")}\n`;
}
