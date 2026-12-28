// The routing behaviour of the site as data. It is written to `routes.json` for the preview
// server and rendered to `.htaccess` for the host; both must give the same answers.
//
// Patterns are regular expressions anchored with `^/` and `$` over the percent-decoded path.
// Only syntax shared by JavaScript and PCRE is used, without look-around. Templates use Apache
// notation: `$N` is a capture of the pattern, `%N` one of the query condition, `\$` is literal.
// Property order matters: it is the key order in `routes.json`.

export type Header = { name: string; value: string };

/** Extra headers for existing files below a prefix such as `/main-media/`. */
export type PathHeaders = { prefix: string; headers: Header[] };

export type MimeType = { extension: string; mime: string };

export type ErrorPages = { not_found: string; gone: string };

/**
 * What happens to the original query of a redirect. `Merge` puts the target query first; when the
 * original query sets a key of the target, the original is dropped entirely.
 */
export type QueryMode = "Keep" | "Drop" | "Merge";

/**
 * `LegacyId`: the first `p` value, or `page_id` when `p` is absent, is this id (1-10 digits).
 * `AnyLegacyId`: it is any valid number. `Page`: the first `page` value is 1-5 digits and at
 * least 2; `%1` is the number without leading zeros. `Search`: the first `q` value is not blank.
 */
export type QueryCond = { LegacyId: { id: number } } | "AnyLegacyId" | "Page" | "Search";

export type Action =
  | { Redirect: { status: number; target: string; query: QueryMode } }
  | "Gone"
  | "NotFound"
  | { Rewrite: { target: string } };

/** Group of a rule, with the comment used in `.htaccess`. */
export const SECTION_TITLES = {
  HostRedirects: "Host redirects (www to apex, bantuan to support)",
  Gone: "Retired WordPress code, dumps, and private files answer 410",
  Blocked: "Support-only areas and internal variants answer 404",
  TrailingSlash: "Trailing slash: pages gain one, files lose it (308)",
  StaticRedirects: "Static redirect table (support app, renamed pages, WordPress archives)",
  ReleaseRedirects: "Release redirects",
  LegacyUploads: "Legacy WordPress uploads redirect to local media (307)",
  LegacyId: "Legacy ids: /?p=<id> and /?page_id=<id>",
  Search: "Listing search: ?q= serves the all-items variant",
  Pagination: "Listing pagination: ?page=N serves the prerendered page",
  Retired: "Retired pages answer 404",
} as const;

export type Section = keyof typeof SECTION_TITLES;

/** Rules are evaluated in order; the first one whose conditions all hold decides. */
export type Rule = {
  section: Section;
  /** Regex over the host name without port; null means every host. */
  host: string | null;
  pattern: string;
  ignore_case: boolean;
  /** The rule is skipped when this regex also matches the path. */
  unless: string | null;
  /** Only for requests as sent by the client, never for internal rewrites. */
  direct: boolean;
  query: QueryCond | null;
  /** Template of a file that must exist for the rule to apply. */
  requires_file: string | null;
  action: Action;
};

export type RouteManifest = {
  apex_host: string;
  /** Headers on every answer, redirects and error pages included. */
  headers: Header[];
  path_headers: PathHeaders[];
  mime_types: MimeType[];
  error_pages: ErrorPages;
  rules: Rule[];
};

/** Everything the manifest needs from the release data. */
export type RouteInputs = {
  /** Host without scheme; `www.` redirects to it and `bantuan.` to `support.` on the same domain. */
  apexHost: string;
  /** Paths of the pages that exist, each ending with `/`. */
  pages: string[];
  /** Legacy WordPress id to permalink. */
  ids: Map<number, string>;
  /** `release.redirects`, answered with 308. */
  redirects: Map<string, string>;
  /** `release.retired`, answered with 404. */
  retired: string[];
  /** Legacy uploads: anchored regex and Apache style target, answered with 307. */
  legacyUploads: Array<[pattern: string, target: string]>;
  /** Listing path to its number of pages. */
  paginated: Map<string, number>;
  /** Listing paths with a search box. */
  searchable: string[];
  /** When false every answer carries `X-Robots-Tag: noindex, nofollow`. */
  indexable: boolean;
};

/** One message per invalid regex or unanchored pattern. */
export function validateManifest(manifest: RouteManifest): string[] {
  const problems: string[] = [];
  manifest.rules.forEach((rule, index) => {
    for (const [label, pattern] of [["pattern", rule.pattern], ["host", rule.host], ["unless", rule.unless]] as const) {
      if (pattern === null) continue;
      try {
        new RegExp(pattern, "u");
      } catch (error) {
        problems.push(`rule ${index} ${label} \`${pattern}\`: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (!rule.pattern.startsWith("^/") || !rule.pattern.endsWith("$"))
      problems.push(`rule ${index} pattern \`${rule.pattern}\` must start with ^/ and end with $`);
  });
  return problems;
}
