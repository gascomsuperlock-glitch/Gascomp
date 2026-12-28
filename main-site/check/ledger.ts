// Parity ledger logic: turns REA browser evidence and release snapshots into rows, and encodes the
// documented URL target table as an independent oracle. Pure functions; no network access.

import { type PageFacts, pageFacts } from "./page";

export const LIVE_ORIGIN = "https://gascompsuperlock.com";
const MAX_HOPS = 20;
const SUPPORT_ORIGIN = "https://support.gascompsuperlock.com";

type Json = Record<string, unknown>;

// Evidence and release files are untrusted, so every access tolerates any type.
export const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export const get = (value: unknown, key: string): unknown =>
  isObject(value) && Object.hasOwn(value, key) ? value[key] : undefined;
export const asArray = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const asString = (value: unknown): string | null => typeof value === "string" ? value : null;

// ------------------------------------------------------------ REA evidence

/** Requested path and query of a ledger row. */
export type Requested = { path: string | null; query: string };

/** One hop of the document redirect chain. */
export type Hop = { url: unknown; status: number | null; location: string | null };

/** One ledger row built from a REA evidence file. */
export type ReaRow = {
  name: string;
  source: "rea";
  evidenceId: string | null;
  requested: Requested;
  chain: Hop[];
  finalUrl: unknown;
  finalStatus: number | null;
  crossOrigin: boolean | null;
  page: PageFacts | null;
  limitations: string[];
};

function splitUrl(raw: string): Requested {
  try {
    const url = new URL(raw, LIVE_ORIGIN);
    return { path: url.pathname, query: url.search };
  } catch {
    return { path: null, query: "" };
  }
}

function headerValue(headers: unknown, name: string): string | null {
  const found = asArray(get(headers, "items"))
    .find((item) => isObject(item) && String(item.name).toLowerCase() === name);
  return asString(get(found, "value"));
}

/** JSON text, so that transaction ids of any type compare by value. */
const eventKey = (id: unknown): string | undefined => id === undefined ? undefined : JSON.stringify(id);

/** One ledger row from a REA evidence file. Never fails; problems are listed in `limitations`. */
export function parseEvidence(evidence: unknown, name: string): ReaRow {
  const row: ReaRow = {
    name,
    source: "rea",
    evidenceId: null,
    requested: { path: null, query: "" },
    chain: [],
    finalUrl: null,
    finalStatus: null,
    crossOrigin: null,
    page: null,
    limitations: [],
  };
  const record = asArray(get(evidence, "records"))[0];
  if (!isObject(record)) {
    row.limitations.push("no evidence record");
    return row;
  }
  row.evidenceId = asString(record.evidence_id);
  const start = get(record.parameters, "start_url");
  const raw = get(start, "url");
  if (typeof raw === "string") {
    row.requested = splitUrl(raw);
    const query = asArray(get(start, "query"));
    if (!row.requested.query && query.length) {
      const search = new URLSearchParams();
      for (const item of query) {
        const key = get(item, "name");
        if (typeof key === "string") search.append(key, String(get(get(item, "value"), "value") ?? ""));
      }
      const text = search.toString();
      row.requested.query = text && `?${text}`;
    }
  } else {
    row.limitations.push("missing start url");
  }

  const result = record.normalized_result;
  const events = get(result, "events");
  const items = asArray(get(events, "items"));
  if (!items.length) row.limitations.push("no network events");
  const completeness = get(result, "completeness");
  if (completeness && completeness !== "complete" && get(completeness, "status") !== "complete")
    row.limitations.push("capture reported incomplete");
  if (get(events, "dropped")) row.limitations.push("network events dropped");

  // Document chain.
  const requests = new Map<string | undefined, Json>();
  const responses = new Map<string | undefined, Json>();
  const responseHeaders = new Map<string | undefined, unknown>();
  const order: (string | undefined)[] = [];
  for (const event of items.filter(isObject)) {
    const id = eventKey(event.transaction_id);
    const document = event.resource_type === "document";
    if (event.kind === "request" && document) {
      requests.set(id, event);
      order.push(id);
    } else if (event.kind === "response" && document) {
      responses.set(id, event);
    } else if (event.kind === "network-content" && event.phase === "response") {
      responseHeaders.set(id, event.headers);
    }
  }
  // A request without a transaction id ends the walk.
  const seen = new Set<string>();
  for (let id = order[0]; id !== undefined && !seen.has(id) && row.chain.length < MAX_HOPS;) {
    seen.add(id);
    const request = requests.get(id);
    const response = responses.get(id);
    const status = response?.status;
    row.chain.push({
      url: get(request?.url, "url") ?? get(response?.url, "url") ?? null,
      status: typeof status === "number" ? status : null,
      location: headerValue(responseHeaders.get(id), "location"),
    });
    const current: string = id;
    id = order.find((candidate) => eventKey(requests.get(candidate)?.redirected_from_transaction_id) === current);
  }
  if (!row.chain.length) row.limitations.push("no document request");
  else if (row.chain.some((hop) => hop.status === null)) row.limitations.push("missing document response");

  // Final URL, status and DOM.
  const lastStep = asArray(get(result, "steps")).at(-1);
  const lastHop = row.chain.at(-1);
  row.finalUrl = get(get(lastStep, "after_url"), "url") ?? lastHop?.url ?? null;
  row.finalStatus = lastHop?.status ?? null;
  if (row.finalUrl) {
    try {
      row.crossOrigin = new URL(String(row.finalUrl)).origin !== LIVE_ORIGIN;
    } catch {
      row.limitations.push("unparseable final url");
    }
  } else {
    row.limitations.push("missing final url");
  }
  const html = get(get(get(get(lastStep, "artifacts"), "dom"), "value"), "text");
  if (typeof html !== "string") {
    row.limitations.push("missing DOM");
  } else {
    row.page = pageFacts(html);
    if (!row.page) row.limitations.push("unparseable DOM");
  }
  return row;
}

// ---------------------------------------------------------------- REST rows

/** A ledger row for a snapshot record that has no REA evidence. */
export type RestRow = {
  name: string;
  source: "rest";
  note: "not REA Evidence";
  requested: { path: string };
  expectedTitle?: unknown;
  kind?: unknown;
};

/** Rows for every record of a v2 snapshot (not REA evidence). */
export function bulkRows(snapshot: unknown): RestRow[] {
  return asArray(get(snapshot, "records")).flatMap((record): RestRow[] => {
    if (!isObject(record) || typeof record.path !== "string") return [];
    return [{
      name: `${String(record.kind)}-${String(record.id)}`,
      source: "rest",
      note: "not REA Evidence",
      requested: { path: record.path },
      expectedTitle: record.title,
      kind: record.kind,
    }];
  });
}

// --------------------------------------------------------- Expected outcome

/** What the new site must answer for a requested path. A `null` status is not modeled. */
export type Expected = {
  rule: string;
  status: number | null;
  location?: string;
  canonical?: string;
  titleIncludes?: string;
};

const DUPLICATES = new Map([
  ["/produk/", "/product/"],
  ["/shop/", "/product/"],
  ["/tentang-kami/", "/about-us/"],
  ["/hubungi-kami/", "/kontak/"],
  ["/join-gascomp/", "/join-reseller/"],
  ["/home/", "/"],
]);

/** Lookup tables built once from a release document. */
export type ReleaseIndex = {
  byPath: Map<string, { kind: string | null; title: string | null }>;
  byId: Map<string, string>;
  categories: Set<string>;
  retired: Set<string>;
  redirects: Map<string, string>;
};

export function releaseIndex(release: unknown): ReleaseIndex {
  const index: ReleaseIndex = {
    byPath: new Map(), byId: new Map(), categories: new Set(), retired: new Set(), redirects: new Map(),
  };
  for (const record of asArray(get(release, "records")).filter(isObject)) {
    const kind = asString(record.kind);
    if (typeof record.path === "string") {
      index.byPath.set(record.path, { kind, title: record.title === undefined ? null : String(record.title) });
      if (typeof record.id === "number") index.byId.set(String(record.id), record.path);
    }
    if (kind === "product" || kind === "post") {
      for (const category of asArray(record.categories)) {
        const path = get(category, "path");
        if (typeof path === "string") index.categories.add(path);
      }
    }
  }
  for (const path of asArray(get(release, "retired")))
    if (typeof path === "string") index.retired.add(path);
  const redirects = get(release, "redirects");
  if (isObject(redirects))
    for (const [path, target] of Object.entries(redirects)) index.redirects.set(path, String(target));
  return index;
}

const redirect = (rule: string, status: number, location: string): Expected => ({ rule, status, location });

/**
 * What the new site must answer for the requested path. Independent from the routing implementation:
 * this is the documented target table.
 */
export function expectedOutcome(row: unknown, index: ReleaseIndex): Expected {
  const requested = get(row, "requested");
  const path = asString(get(requested, "path")) || "/";
  const query = asString(get(requested, "query")) ?? "";

  // /?p=<id>
  if (path === "/" && query) {
    const id = new URLSearchParams(query).get("p");
    if (id !== null) {
      const target = /^[0-9]+$/.test(id) ? index.byId.get(id.replace(/^0+/, "") || "0") : undefined;
      return target === undefined ? { rule: "post-id-unknown", status: 404 } : redirect("post-id", 308, target);
    }
  }

  // Customer support flows live on the support application.
  if (path === "/dll") return redirect("trailing-slash", 308, "/dll/");
  if (path === "/dll/") return redirect("support", 308, `${SUPPORT_ORIGIN}/klaim-garansi`);
  if (/^\/(klaim-garansi|lapor-kendala|service-center|gascomp-care)(\/.*)?$/.test(path)) {
    return path.endsWith("/")
      ? redirect("support", 308, `${SUPPORT_ORIGIN}${path.slice(0, -1)}`)
      : redirect("trailing-slash", 308, `${path}/`);
  }

  const record = index.byPath.get(path);
  if (record) {
    const expected: Expected = { rule: "record", status: 200, canonical: path };
    if (record.kind !== "page" && record.title !== null) expected.titleIncludes = record.title;
    return expected;
  }
  const target = index.redirects.get(path);
  if (target !== undefined) return redirect("release-redirect", 308, target);
  if (index.retired.has(path)) return { rule: "retired", status: 404 };
  if (index.categories.has(path)) return { rule: "category", status: 200, canonical: path };

  // Gone and unmodeled prefixes.
  if (path.startsWith("/wp-admin") || path.startsWith("/wp-json") || path === "/wp-login.php" || path.endsWith(".php"))
    return { rule: "gone", status: 410 };
  if (path.startsWith("/wp-content/")) return { rule: "unmodeled", status: null };

  // Unslashed path: 308 to the slashed path (one hop only).
  if (!path.endsWith("/")) return redirect("trailing-slash", 308, `${path}/${query}`);

  const duplicate = DUPLICATES.get(path);
  if (duplicate) return redirect("duplicate", 308, duplicate);
  if (path === "/feed/") return redirect("feed", 308, "/blog/");
  if (path === "/promo/") return redirect("promo", 307, "/product/");
  if (path === "/panduan/") return redirect("guides-index", 308, "/panduan-instalasi/");
  if (path.startsWith("/kategori/")) return redirect("kategori", 308, "/panduan-instalasi/");
  if (/^\/panduan\/[^/]+-copy-[0-9]+\/$/.test(path)) return redirect("guide-copy", 308, "/panduan-instalasi/");
  if (path.startsWith("/tag/") || path.startsWith("/author/")) return redirect("tag-author", 308, "/blog/");
  if (path.startsWith("/product-tag/") || path.startsWith("/brand/"))
    return redirect("product-tag-brand", 308, "/product/");
  const page = /^(\/(?:[^/]+\/)*?)page\/([0-9]+)\/$/.exec(path);
  if (page) return redirect("pagination", 308, `${page[1]}?page=${page[2]}`);
  const product = /^\/product\/([^/]+)\/$/.exec(path);
  if (product) return redirect("product-legacy", 308, `/produk/${product[1]}/`);
  const dated = /^\/[0-9]{4}\/[0-9]{2}\/[0-9]{2}\/([^/]+)\/$/.exec(path);
  if (dated) return redirect("dated-permalink", 308, `/${dated[1]}/`);
  return { rule: "unknown", status: 404 };
}

// --------------------------------------------------------------- Comparison

/** `path + search` of a URL resolved against a placeholder origin; `null` for empty or unparseable input. */
export function sitePath(value: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, "http://same-site.invalid");
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

/**
 * What a request actually answered. `location` comes with `status`; `title` and `canonical` are
 * present only when an HTML body was read.
 */
export type Observed = {
  status?: number;
  location?: string | null;
  title?: string | null;
  canonical?: string | null;
};

/** Result of comparing an expected outcome with an observed one. */
export type Comparison = { ok: boolean; differences: string[] };

const normalizeText = (value: string): string => value.replace(/\s+/g, " ").trim().toLowerCase();

/** Compare an expected outcome with the observed status, location, canonical and title. */
export function compareOutcome(expected: Expected | null, observed: Observed): Comparison {
  const differences: string[] = [];
  if (!expected || expected.status === null) return { ok: true, differences };
  if (observed.status !== expected.status)
    differences.push(`status expected ${expected.status}, got ${observed.status ?? "none"}`);
  const { location, canonical, titleIncludes } = expected;
  if (location !== undefined) {
    // An absolute expectation (another origin) must match exactly; same-site ones by path.
    const absolute = location.startsWith("http://") || location.startsWith("https://");
    const got = absolute ? observed.location ?? null : sitePath(observed.location ?? "");
    if (got !== (absolute ? location : sitePath(location)))
      differences.push(`location expected ${location}, got ${got ?? "none"}`);
  }
  if (canonical !== undefined) {
    const got = sitePath(observed.canonical ?? "")?.split("?")[0] ?? null;
    if (got !== canonical) differences.push(`canonical expected ${canonical}, got ${got ?? "none"}`);
  }
  if (titleIncludes !== undefined) {
    const title = observed.title ?? "";
    if (!normalizeText(title).includes(normalizeText(titleIncludes)))
      differences.push(`title expected to include "${titleIncludes}", got "${title}"`);
  }
  return { ok: !differences.length, differences };
}

// --------------------------------------------------------------- Live delta

/** Short note when live behaviour differs from the new target; otherwise `null`. */
export function liveDelta(row: unknown, expected: Expected): string | null {
  const { status } = expected;
  if (status === null || get(row, "source") !== "rea") return null;
  const first = asArray(get(row, "chain"))[0];
  const firstStatus = get(first, "status");
  if (typeof firstStatus !== "number") return null;
  const finalUrl = get(row, "finalUrl");
  const finalPath = finalUrl ? sitePath(String(finalUrl)) : null;
  const redirects = firstStatus >= 300 && firstStatus < 400;
  const path = String(get(get(row, "requested"), "path") ?? "");
  const firstLocation = sitePath(asString(get(first, "location")) ?? "");
  const location = expected.location ?? "undefined";

  switch (status) {
    case 404:
      if (redirects && finalPath === "/")
        return `live answered ${firstStatus} to the home page for ${path}; new site answers 404`;
      if (redirects)
        return `live answered ${firstStatus} to ${finalPath ?? "another URL"} for ${path}; new site answers 404`;
      return firstStatus === 200 ? `live rendered 200 for ${path}; new site answers 404` : null;
    case 410:
      return firstStatus !== 410 ? `live answered ${firstStatus} for ${path}; new site answers 410` : null;
    case 307:
    case 308:
      if (firstStatus === 200) return `live rendered 200 for ${path}; new site redirects to ${location}`;
      if (!redirects) return `live answered ${firstStatus} for ${path}; new site redirects to ${location}`;
      return firstLocation !== null && sitePath(location) !== firstLocation
        ? `live redirects ${path} to ${firstLocation}; new site redirects to ${location}`
        : null;
    case 200:
      if (redirects)
        return `live redirects ${path} to ${firstLocation ?? finalPath ?? "another URL"}; new site renders 200`;
      return firstStatus !== 200 ? `live answered ${firstStatus} for ${path}; new site renders 200` : null;
    default:
      return null;
  }
}
