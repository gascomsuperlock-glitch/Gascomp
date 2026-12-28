// Content normalization: WordPress HTML into a small safe node tree, plus the record, category,
// price and URL rules of the public export.

import { type DefaultTreeAdapterTypes as Tree, parseFragment } from "parse5";
import { purchaseUrl } from "../core/purchase";
import type { Category, ContentNode, Form, Image, Kind, Price, SiteRecord } from "../core/types";

export const SOURCE_ORIGIN = "https://gascompsuperlock.com";

const TAGS = new Set([
  "p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "strong", "em", "b", "i", "br",
  "blockquote", "a", "img", "table", "thead", "tbody", "tr", "th", "td",
]);
const DISCARD = new Set([
  "script", "style", "iframe", "object", "embed", "svg", "math", "template", "noscript", "form",
  "input", "button", "select", "textarea", "link", "meta", "base", "video", "audio",
]);
const TRUSTED_LINKS = new Set([
  "gascompsuperlock.com", "www.gascompsuperlock.com", "support.gascompsuperlock.com", "wa.me",
  "www.youtube.com", "youtube.com", "youtu.be", "www.instagram.com", "instagram.com",
  "www.facebook.com", "facebook.com", "shopee.co.id", "www.tokopedia.com", "tokopedia.com",
]);

/** The first `count` UTF-16 units, without leaving half of a surrogate pair behind. */
export const utf16Prefix = (text: string, count: number): string =>
  text.length <= count ? text : text.slice(0, count).replace(/[\ud800-\udbff]$/, "");

const parseUrl = (value: string): URL | null => URL.parse(value, SOURCE_ORIGIN);

/** The normalized URL, or `null` when the URL is not allowed. */
export function safeUrl(value: string, image: boolean): string | null {
  if (value.length > 2048 || /[\u0000-\u0020\u007f\\]/.test(value)) return null;
  const url = parseUrl(value);
  if (!url || url.username || url.password || url.port) return null;
  const host = url.hostname;
  if (image) {
    const allowed = (url.protocol === "http:" || url.protocol === "https:") &&
      (host === "gascompsuperlock.com" || host === "www.gascompsuperlock.com") &&
      // The parser drops a default port, so an explicit one is refused from the original text.
      !/^(?:https?:)?\/\/[^/]*:[0-9]+(?:[/?#]|$)/i.test(value) &&
      url.pathname.startsWith("/wp-content/uploads/") &&
      /\.(?:png|jpe?g|webp|gif|avif)$/i.test(url.pathname);
    return allowed ? SOURCE_ORIGIN + url.pathname : null;
  }
  if (url.protocol !== "https:" || !TRUSTED_LINKS.has(host)) return null;
  if (host === "gascompsuperlock.com" &&
    (/\.(?:php|sql|zip|gz|bak)(?:\/|$)/i.test(url.pathname) ||
      /^\/wp-(?:admin|json|content|includes)(?:\/|$)/i.test(url.pathname)))
    return null;
  return url.href;
}

/** Pathname of a permalink on the source origin, without query or fragment. */
export function sourcePath(value: string): string {
  const safe = safeUrl(value, false);
  const url = safe === null ? null : new URL(safe);
  if (!url || url.hostname !== "gascompsuperlock.com" || url.search || url.hash || /%2f|%5c|%00/i.test(url.pathname))
    throw new Error("Invalid source permalink");
  return url.pathname;
}

const declaration = (property: string, value: string): RegExp =>
  new RegExp(`^\\s*${property}\\s*:\\s*(?:${value})\\s*(?:!\\s*important\\s*)?$`, "i");
const ZERO = "[+-]?(?:0+(?:\\.0*)?|\\.0+)(?:px|em|rem|%)?";
const LEFT_9999 = declaration("left", "-9999px");
const ABSOLUTE = declaration("position", "absolute");
const DISPLAY_NONE = declaration("display", "none");
const VISIBILITY_HIDDEN = declaration("visibility", "hidden");
const FONT_SIZE_ZERO = declaration("font-size", ZERO);
const HEIGHT_ZERO = declaration("height", ZERO);
const OVERFLOW_HIDDEN = declaration("overflow", "hidden");
const OFF_SCREEN = /^\s*(?:left|top)\s*:\s*(-[0-9]+(?:\.[0-9]+)?)px\s*(?:!\s*important\s*)?$/i;

type Attrs = ReadonlyMap<string, string>;

/**
 * "injection" for the three markers of injected spam (the subtree is dropped), "style" for generic
 * hiding styles, which themes also use for real content: it is kept and only flagged for review.
 */
function hiddenMarker(attrs: Attrs): "injection" | "style" | null {
  if (attrs.get("class")?.includes("so-news-block") || attrs.has("data-batch")) return "injection";
  const declarations = (attrs.get("style") ?? "").replace(/\/\*[\s\S]*?\*\//g, "").split(";");
  const has = (pattern: RegExp) => declarations.some((item) => pattern.test(item));
  if (has(LEFT_9999)) return "injection";
  // A thousand pixels distinguishes off-screen positioning from small layout offsets.
  const offScreen = declarations.some((item) => Number(OFF_SCREEN.exec(item)?.[1]) <= -1000);
  return (has(ABSOLUTE) && offScreen) || has(DISPLAY_NONE) || has(VISIBILITY_HIDDEN) || has(FONT_SIZE_ZERO) ||
    (has(HEIGHT_ZERO) && has(OVERFLOW_HIDDEN)) ? "style" : null;
}

export type Normalized = {
  /** Safe node tree. */
  nodes: ContentNode[];
  /** Removed content counts by reason, in first-seen order. */
  removed: Record<string, number>;
  /** Form schemas (field names and types only). */
  forms: Form[];
};

const add = (removed: Record<string, number>, key: string, count = 1): void => {
  removed[key] = (removed[key] ?? 0) + count;
};
/** Image hosts come from the content, so only a bounded number of them is recorded. */
const hostLimitReached = (removed: Record<string, number>, key: string): boolean =>
  !(key in removed) && Object.keys(removed).filter((item) => item.startsWith("image-host:")).length >= 20;

const childNodes = (node: Tree.Node): Tree.ChildNode[] => ("childNodes" in node ? node.childNodes : []);
const attributes = (element: Tree.Element): Attrs => {
  const attrs = new Map<string, string>();
  for (const { name, value } of element.attrs) if (!attrs.has(name)) attrs.set(name, value);
  return attrs;
};

function collectFields(node: Tree.Node, level: number, fields: Form["fields"]): void {
  if (level > 80 || fields.length > 200) throw new Error("Form structure exceeds import limit");
  if ("tagName" in node && ["input", "textarea", "select"].includes(node.tagName)) {
    const attrs = attributes(node);
    // Never preserve values, nonces, hidden fields or submission destinations.
    if (attrs.get("type") !== "hidden")
      fields.push({
        name: utf16Prefix(attrs.get("name") ?? "", 120),
        type: utf16Prefix(attrs.get("type") || node.tagName, 40),
        required: attrs.has("required"),
      });
  }
  for (const child of childNodes(node)) collectFields(child, level + 1, fields);
}

export function normalizeHtml(html: string): Normalized {
  if (Buffer.byteLength(html) > 2_000_000) throw new Error("Content exceeds import limit");
  const removed: Record<string, number> = {};
  const forms: Form[] = [];
  let count = 1;

  function image(attrs: Attrs): ContentNode[] {
    const src = attrs.get("src");
    const isData = (value: string) => /^data:/i.test(value);
    const candidates = [src];
    if (!src || isData(src)) {
      candidates.push(attrs.get("data-src"), attrs.get("data-lazy-src"));
      for (const item of (attrs.get("srcset") ?? "").split(",")) candidates.push(item.trim().split(/\s+/)[0]);
    }
    for (const candidate of candidates) {
      const safe = candidate === undefined ? null : safeUrl(candidate, true);
      if (safe) return [{ tag: "img", src: safe, alt: utf16Prefix(attrs.get("alt") ?? "", 500), children: [] }];
    }
    add(removed, "image-url");
    const value = candidates.find((item) => item && !isData(item)) ?? src;
    const url = value ? parseUrl(value) : null;
    const key = url ? `image-host:${url.protocol}//${url.host}` : "image-host:invalid";
    if (!hostLimitReached(removed, key)) add(removed, key);
    return [];
  }

  function walk(node: Tree.ChildNode, depth: number): ContentNode[] {
    if (++count > 40_000 || depth > 80) throw new Error("Content structure exceeds import limit");
    if (node.nodeName === "#text") return [{ text: (node as Tree.TextNode).value }];
    if (!("tagName" in node)) return [];
    const tag = node.tagName;
    const attrs = attributes(node);
    const hidden = hiddenMarker(attrs);
    if (hidden === "injection") {
      add(removed, "hidden-injection");
      return [];
    }
    if (hidden === "style") add(removed, "hidden-style");
    if (DISCARD.has(tag)) {
      add(removed, tag);
      if (tag === "form") {
        const fields: Form["fields"] = [];
        collectFields(node, 0, fields);
        forms.push({ fields });
      }
      return [];
    }
    const children = node.childNodes.flatMap((child) => walk(child, depth + 1));
    if (!TAGS.has(tag)) return children;
    if (tag === "img") return image(attrs);
    if (tag === "a") {
      const raw = attrs.get("href");
      const href = raw === undefined ? null : safeUrl(raw, false);
      if (href === null) {
        add(removed, "link-url");
        return children;
      }
      return [{ tag, href, children }];
    }
    return [{ tag, children }];
  }

  const nodes = parseFragment(html).childNodes.flatMap((child) => walk(child, 1));
  return { nodes, removed, forms };
}

const collapseSpace = (text: string): string => text.replace(/\s+/g, " ").trim();

/** All text of the safe tree, whitespace collapsed. */
export function plainText(html: string): string {
  const text = (nodes: ContentNode[]): string =>
    nodes.map((node) => node.text ?? text(node.children ?? [])).join(" ");
  return collapseSpace(text(normalizeHtml(html).nodes));
}

type Dict = Record<string, unknown>;
/** Property access on untrusted JSON: anything but an object has no properties. */
const get = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value) && Object.hasOwn(value, key)
    ? (value as Dict)[key]
    : undefined;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const isPositiveId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;

function textOf(value: unknown): string {
  if (typeof value !== "string") throw new Error("Content exceeds import limit");
  return value;
}
/** A missing or empty field reads as the empty string. */
const optionalText = (value: unknown): string => (value ? textOf(value) : "");

export function postCategory(term: unknown): Category {
  const id = get(term, "id");
  const rawName = get(term, "name");
  const name = typeof rawName === "string" ? plainText(rawName) : "";
  if (!isPositiveId(id) || !name) throw new Error("Invalid source category");
  const link = get(term, "link");
  if (typeof link !== "string") throw new Error("Invalid source permalink");
  return { id, name, path: sourcePath(link) };
}

/** Whether the parts name a real calendar day. */
export function isCalendarDay(year: number, month: number, day: number): boolean {
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return days !== undefined && day >= 1 && day <= days;
}

function timestamp(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})$/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match.map(Number) as number[];
  return isCalendarDay(year!, month!, day!) && hour! < 24 && minute! < 60 && second! < 60 ? `${value}.000Z` : null;
}

function excerptText(html: string): string {
  const text = plainText(html);
  if (text.length <= 320) return text;
  const prefix = text.slice(0, 319);
  const boundary = text[319] === " " ? prefix.length : prefix.lastIndexOf(" ");
  return `${prefix.slice(0, Math.max(boundary, 0)).trimEnd()}…`;
}

function productPrice(prices: unknown): Price | null {
  const unit = get(prices, "currency_minor_unit");
  if (get(prices, "currency_code") !== "IDR" || !Number.isInteger(unit) ||
    (unit as number) < 0 || (unit as number) > 20)
    return null;
  const amountOf = (value: unknown): number | null => {
    if (typeof value !== "string" || !/^[0-9]+$/.test(value)) return null;
    const minor = Number(value);
    const amount = minor / 10 ** (unit as number);
    return Number.isSafeInteger(minor) && Number.isSafeInteger(amount) && amount > 0 ? amount : null;
  };
  const amount = amountOf(get(prices, "price"));
  if (amount === null) return null;
  const regular = amountOf(get(prices, "regular_price"));
  return { amount, regular: regular !== null && regular > amount ? regular : null, currency: "IDR" };
}

const KINDS: readonly string[] = ["page", "post", "product", "guide"] satisfies Kind[];

/** `categories` maps post category ids to their normalized objects. */
export function normalizeRecord(record: unknown, kind: string, categories: ReadonlyMap<number, Category>): SiteRecord {
  const id = get(record, "id");
  if (!isPositiveId(id) || !KINDS.includes(kind)) throw new Error("Invalid source record");
  const slug = get(record, "slug");
  if (typeof slug !== "string" || !/^[A-Za-z0-9%_-]{1,200}$/.test(slug)) throw new Error("Invalid source slug");
  const isProduct = kind === "product";
  if (get(record, "is_password_protected") || get(get(record, "content"), "protected"))
    throw new Error("Protected content cannot be imported");
  const link = get(record, isProduct ? "permalink" : "link");
  const path = sourcePath(typeof link === "string" ? link : "\0");
  const body = optionalText(isProduct ? get(record, "description") : get(get(record, "content"), "rendered"));
  const result = normalizeHtml(body);
  const title = plainText(isProduct ? textOf(get(record, "name")) : optionalText(get(get(record, "title"), "rendered")));
  const short = optionalText(isProduct ? get(record, "short_description") : get(get(record, "excerpt"), "rendered"));
  const shortResult = isProduct && short.trim() ? normalizeHtml(short) : null;
  if (shortResult) {
    result.forms.push(...shortResult.forms);
    for (const [key, count] of Object.entries(shortResult.removed)) {
      if (!(key.startsWith("image-host:") && hostLimitReached(result.removed, key))) add(result.removed, key, count);
    }
  }

  const altOf = (value: unknown) => plainText(value ? textOf(value) : title);
  let images: Image[] = [];
  if (isProduct) {
    images = list(get(record, "images")).flatMap((item) => {
      const raw = get(item, "src");
      const src = typeof raw === "string" ? safeUrl(raw, true) : null;
      const alt = altOf(get(item, "alt"));
      return src ? [{ src, alt }] : [];
    });
  } else {
    const featured = list(get(get(record, "_embedded"), "wp:featuredmedia"))[0];
    const raw = get(featured, "source_url");
    const src = typeof raw === "string" ? safeUrl(raw, true) : null;
    if (src) images = [{ src, alt: altOf(get(featured, "alt_text")) }];
  }

  const terms = list(get(record, "categories"));
  const recordCategories = isProduct
    ? terms.map(postCategory)
    : kind === "post"
      ? terms.flatMap((term) => categories.get(term as number) ?? [])
      : [];

  const productType = get(record, "type") === "external" ? "external" : "simple";
  const external = get(get(record, "add_to_cart"), "url");
  // Key order is part of the record digest.
  return {
    id,
    kind: kind as Kind,
    path: path.endsWith("/") ? path : `${path}/`,
    slug,
    title,
    date: isProduct ? null : timestamp(get(record, "date_gmt")),
    modified: isProduct ? null : timestamp(get(record, "modified_gmt")),
    excerpt: excerptText(plainText(short) ? short : body),
    nodes: result.nodes,
    removed: result.removed,
    forms: result.forms,
    ...(isProduct && {
      productType,
      purchasable: get(record, "is_purchasable") === true,
      inStock: get(record, "is_in_stock") === true,
      price: productPrice(get(record, "prices")),
      ...(productType === "external" && { purchaseUrl: purchaseUrl(external) }),
      ...(shortResult && { shortNodes: shortResult.nodes }),
    }),
    images,
    categories: recordCategories,
  };
}
