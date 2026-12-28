// Turn the release data into the route manifest.

import { compareUtf8, sortedStrings } from "../lib/order";
import type { Action, Header, QueryMode, RouteInputs, RouteManifest, Rule, Section } from "./manifest";
import { escapeRegex, percentDecode } from "./text";

export type { RouteInputs, RouteManifest } from "./manifest";

const SECURITY_HEADERS: readonly Header[] = [
  { name: "X-Content-Type-Options", value: "nosniff" },
  { name: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { name: "X-Frame-Options", value: "DENY" },
  { name: "Content-Security-Policy", value: "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'" },
];

/** Support-app pages; the support app has no trailing slash. */
const SUPPORT_PATHS = ["klaim-garansi", "lapor-kendala", "service-center", "gascomp-care"];

/** One or more path segments. */
const SEGMENTS = "[^/]+(?:/[^/]+)*";
const WELL_KNOWN = String.raw`^/\.well-known(?:/|$)`;

const MIME_TYPES: ReadonlyArray<readonly [string, string]> = [
  ["css", "text/css"], ["gif", "image/gif"], ["html", "text/html"], ["ico", "image/x-icon"], ["jpeg", "image/jpeg"],
  ["jpg", "image/jpeg"], ["js", "text/javascript"], ["json", "application/json"], ["png", "image/png"],
  ["svg", "image/svg+xml"], ["txt", "text/plain"], ["webp", "image/webp"], ["woff2", "font/woff2"],
  ["xml", "application/xml"],
];

/** Escape `$`, `%` and `\` so that a literal is not read as a back-reference. */
const escapeTemplate = (text: string): string => text.replace(/[$%\\]/g, "\\$&");

/** A rule for every host that ignores case and has no further condition. */
function rule(section: Section, pattern: string, action: Action, extra: Partial<Rule> = {}): Rule {
  // The spread only overrides values, so the key order stays as written here.
  return {
    section, host: null, pattern, ignore_case: true, unless: null, direct: false, query: null,
    requires_file: null, action, ...extra,
  };
}

function redirect(
  section: Section, pattern: string, target: string, status: number, query: QueryMode, extra?: Partial<Rule>,
): Rule {
  return rule(section, pattern, { Redirect: { status, target, query } }, extra);
}

const permanent = (pattern: string, target: string): Rule =>
  redirect("StaticRedirects", pattern, target, 308, "Keep");
const paged = (pattern: string, target: string): Rule =>
  redirect("StaticRedirects", pattern, target, 308, "Merge");
const temporary = (pattern: string, target: string): Rule =>
  redirect("StaticRedirects", pattern, target, 307, "Keep");

/** Retired WordPress code, dumps and private files; a trailing slash is tolerated. */
function goneRules(): Rule[] {
  const gone = (pattern: string, unless: string | null = null) => rule("Gone", pattern, "Gone", { unless });
  return [
    gone("^/wp-admin(?:/.*)?$"),
    gone(String.raw`^/wp-login\.php/?$`),
    gone("^/wp-json(?:/.*)?$"),
    gone("^/wp-includes(?:/.*)?$"),
    gone(String.raw`^/xmlrpc\.php/?$`),
    gone(String.raw`^/.*\.(?:php[1-7]?|phtml?|pht|phps|phar)(?:/.*)?$`),
    gone("^/wp-content/plugins(?:/.*)?$"),
    gone("^/wp-content/themes(?:/.*)?$"),
    gone("^/wp-content/mu-plugins(?:/.*)?$"),
    gone("^/wp-content/upgrade(?:/.*)?$"),
    gone("^/wp-content/cache(?:/.*)?$"),
    gone(String.raw`^/wp-content/[^/]+\.[^/]+/?$`),
    gone(
      String.raw`^/.*\.(?:sql(?:\.gz)?|zip|7z|rar|tar(?:\.(?:gz|bz2))?|tgz|gz|bz2|bak|old|log|swp)/?$`,
      String.raw`^/\.well-known/`,
    ),
    gone(String.raw`^/(?:.*/)?\.(?:env(?:\.[^/]+)?|htaccess(?:\.[^/]+)?|htpasswd|DS_Store)/?$`),
    gone(String.raw`^/(?:.*/)?\.git(?:/.*)?$`),
  ];
}

function blockedRules(): Rule[] {
  return [
    ...["admin", "api", "warranty", "care-direct"].map((name) => rule("Blocked", `^/${name}(?:/.*)?$`, "NotFound")),
    // The prerendered variants (/_p/<N>/..., /_p/all/...) are not public addresses.
    rule("Blocked", "^/+_p(?:/.*)?$", "NotFound", { direct: true }),
  ];
}

/** Pages gain a trailing slash, files lose it. */
function trailingSlashRules(): Rule[] {
  const extra = { unless: WELL_KNOWN };
  return [
    redirect("TrailingSlash", String.raw`^/((?:[^/]+/)*[^/]+\.[A-Za-z0-9_]+)/$`, "/$1", 308, "Keep", extra),
    redirect("TrailingSlash", "^/((?:[^/]+/)*[^/.]+)$", "/$1/", 308, "Keep", extra),
  ];
}

function staticRedirects(support: string): Rule[] {
  return [
    ...SUPPORT_PATHS.flatMap((name) => [
      permanent(`^/${name}/$`, `${support}/${name}`),
      permanent(`^/${name}/(${SEGMENTS})/$`, `${support}/${name}/$1`),
    ]),
    permanent("^/dll/$", `${support}/klaim-garansi`),
    permanent("^/produk/$", "/product/"),
    permanent("^/shop/$", "/product/"),
    permanent("^/tentang-kami/$", "/about-us/"),
    permanent("^/hubungi-kami/$", "/kontak/"),
    permanent("^/join-gascomp/$", "/join-reseller/"),
    permanent("^/home/$", "/"),
    // WordPress archives and feeds.
    permanent(`^/tag/(?:${SEGMENTS}/)?$`, "/blog/"),
    permanent(`^/author/(?:${SEGMENTS}/)?$`, "/blog/"),
    permanent("^/feed/$", "/blog/"),
    permanent("^/comments/feed/$", "/blog/"),
    permanent("^/[0-9]{4}/$", "/blog/"),
    permanent("^/[0-9]{4}/[0-9]{2}/$", "/blog/"),
    permanent("^/[0-9]{4}/[0-9]{2}/[0-9]{2}/([^/]+)/$", "/$1/"),
    permanent(`^/(${SEGMENTS})/feed/$`, "/$1/"),
    // Pagination: /page/N/ becomes ?page=N on the parent.
    paged("^/blog/page/([0-9]+)/$", "/blog/?page=$1"),
    paged("^/category/([^/]+)/page/([0-9]+)/$", "/category/$1/?page=$2"),
    paged(`^/product-category/(${SEGMENTS})/page/([0-9]+)/$`, "/product-category/$1/?page=$2"),
    paged("^/shop/page/([0-9]+)/$", "/product/?page=$1"),
    paged("^/product/page/([0-9]+)/$", "/product/?page=$1"),
    // Products and catalog taxonomies.
    permanent("^/product/([^/]+)/$", "/produk/$1/"),
    permanent(`^/product-tag/(?:${SEGMENTS}/)?$`, "/product/"),
    permanent(`^/brand/(?:${SEGMENTS}/)?$`, "/product/"),
    // Guides.
    permanent("^/panduan/$", "/panduan-instalasi/"),
    permanent(`^/kategori/(?:${SEGMENTS}/)?$`, "/panduan-instalasi/"),
    // Shop flows without a replacement.
    temporary("^/promo/$", "/product/"),
    temporary("^/cart/$", "/product/"),
    temporary("^/checkout/$", "/product/"),
    temporary(`^/my-account/(?:${SEGMENTS}/)?$`, "/product/"),
    // Yoast and WordPress core sitemaps.
    permanent(String.raw`^/sitemap_index\.xml$`, "/sitemap.xml"),
    permanent(String.raw`^/[^/]+-sitemap\.xml$`, "/sitemap.xml"),
    permanent(String.raw`^/[^/]+-sitemap[0-9]+\.xml$`, "/sitemap.xml"),
  ];
}

/**
 * `^/(a/|b/)$`, where `$1` is the path without its leading slash; null without any path.
 * The paths must already be decoded, because rules match the decoded request path.
 */
function listingPattern(paths: Iterable<string>): string | null {
  const rooted = sortedStrings(new Set([...paths].filter((path) => path.startsWith("/"))));
  return rooted.length === 0 ? null : `^/(${rooted.map((path) => escapeRegex(path.slice(1))).join("|")})$`;
}

/** `?q=` and `?page=N` on listings. Data-driven rules are case-sensitive, like the page lookup. */
function listingRules(inputs: RouteInputs): Rule[] {
  const rules: Rule[] = [];
  const exact = { ignore_case: false };
  const rewrite = (section: Section, pattern: string, query: "Search" | "Page", file: string): Rule =>
    rule(section, pattern, { Rewrite: { target: `/${file}` } }, { ...exact, query, requires_file: file });

  // Search wins over pagination: the all-items variant is filtered in the browser.
  const search = listingPattern(inputs.searchable.map((path) => percentDecode(path)));
  if (search !== null) rules.push(rewrite("Search", search, "Search", "_p/all/$1index.html"));

  const counts = new Map<string, number>();
  for (const [path, pages] of inputs.paginated) {
    if (pages < 2 || !path.startsWith("/")) continue;
    const decoded = percentDecode(path);
    counts.set(decoded, Math.max(counts.get(decoded) ?? 0, pages));
  }
  const pattern = listingPattern(counts.keys());
  if (pattern === null) return rules;
  rules.push(rewrite("Pagination", pattern, "Page", "_p/%1/$1index.html"));
  // A number past the end shows the last page.
  for (const [path, pages] of [...counts].sort(([a], [b]) => compareUtf8(a, b))) {
    const single = listingPattern([path]);
    if (single !== null) rules.push(rewrite("Pagination", single, "Page", `_p/${pages}/$1index.html`));
  }
  // Nothing prerendered at all for that listing: 404.
  rules.push(rule("Pagination", pattern, "NotFound", { ...exact, query: "Page" }));
  return rules;
}

/**
 * Rule order matters: host redirects, then the 410/404 blocks (answered before the slash
 * normalization), the slash normalization, static redirects and finally the data-driven rules.
 */
export function buildManifest(inputs: RouteInputs): RouteManifest {
  const apex = inputs.apexHost;
  const support = `https://support.${apex}`;
  const exact = { ignore_case: false };

  // Host redirects run before every other redirect and keep path, slash and query.
  const hosts = [["www", `https://${apex}`], ["bantuan", support]].map(([host, origin]) =>
    redirect("HostRedirects", "^/(.*)$", `${origin}/$1`, 308, "Keep", { host: `^${escapeRegex(`${host}.${apex}`)}$` }));

  const release = [...inputs.redirects].sort(([a], [b]) => compareUtf8(a, b)).map(([from, to]) =>
    redirect("ReleaseRedirects", `^${escapeRegex(percentDecode(from))}$`, escapeTemplate(to), 308, "Drop", exact));

  const uploads = inputs.legacyUploads.map(([pattern, target]) =>
    redirect("LegacyUploads", pattern, target, 307, "Drop", exact));

  // /?p=<id>: the permalink when known, 404 for any other valid id.
  const ids = [...inputs.ids].sort(([a], [b]) => a - b).map(([id, path]) =>
    redirect("LegacyId", "^/$", escapeTemplate(path), 308, "Drop", { query: { LegacyId: { id } } }));

  // A retired path whose page still exists keeps serving it.
  const pages = new Set(inputs.pages.map((path) => percentDecode(path)));
  const retired = sortedStrings(new Set(
    inputs.retired.map((path) => percentDecode(path)).filter((path) => path.startsWith("/") && !pages.has(path)),
  )).map((path) => rule("Retired", `^${escapeRegex(path)}$`, "NotFound", exact));

  const headers = SECURITY_HEADERS.map((header) => ({ ...header }));
  if (!inputs.indexable) headers.push({ name: "X-Robots-Tag", value: "noindex, nofollow" });

  return {
    apex_host: apex,
    headers,
    path_headers: [
      { prefix: "/main-media/", headers: [{ name: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { prefix: "/assets/", headers: [{ name: "Cache-Control", value: "public, max-age=3600" }] },
    ],
    mime_types: MIME_TYPES.map(([extension, mime]) => ({ extension, mime })),
    error_pages: { not_found: "404.html", gone: "410.html" },
    rules: [
      ...hosts,
      ...goneRules(),
      ...blockedRules(),
      ...trailingSlashRules(),
      ...staticRedirects(support),
      ...release,
      ...uploads,
      ...ids,
      rule("LegacyId", "^/$", "NotFound", { query: "AnyLegacyId" }),
      ...listingRules(inputs),
      ...retired,
    ],
  };
}
