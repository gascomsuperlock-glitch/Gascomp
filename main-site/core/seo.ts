// Pure helpers: routing views, SEO strings, pagination, price, date and WhatsApp formatting.

import { isMediaPath, type MainSiteIndex } from "./release";
import type { Category, CategoryEntry, Image, Kind, Language, SiteRecord } from "./types";

export const PAGE_SIZE = 12;
export const SUPPORT_URL = "https://support.gascompsuperlock.com/";
export const WARRANTY_URL = "https://support.gascompsuperlock.com/klaim-garansi";

export type Channel = "contact" | "reseller";

/** What a slashed path renders. */
export type View =
  | { type: "home" }
  | { type: "catalog" }
  | { type: "blog" }
  | { type: "guides" }
  /** `/kontak/` or `/join-reseller/`, with the legacy page record at the same path, if any. */
  | { type: "channel"; channel: Channel; record: SiteRecord | null }
  | { type: "record"; record: SiteRecord }
  | { type: "category"; entry: CategoryEntry }
  /** A dropped permalink with a replacement (HTTP 308 to `target`). */
  | { type: "redirect"; target: string };

/**
 * Decide what a slashed path renders. Listings and contact channels win over a legacy page
 * record at the same path so they never duplicate each other.
 */
export function resolveView(index: MainSiteIndex, path: string): View | null {
  if (path === "/") return { type: "home" };
  const { redirects } = index.release;
  if (Object.hasOwn(redirects, path)) return { type: "redirect", target: redirects[path]! };
  if (path === "/product/") return { type: "catalog" };
  if (path === "/blog/") return { type: "blog" };
  if (path === "/panduan-instalasi/") return { type: "guides" };
  const record = index.byPath.get(path) ?? null;
  if (path === "/kontak/") return { type: "channel", channel: "contact", record };
  if (path === "/join-reseller/") return { type: "channel", channel: "reseller", record };
  if (record) return { type: "record", record };
  const entry = index.categories.get(path);
  return entry ? { type: "category", entry } : null;
}

export function canonicalUrl(origin: string, path: string): string {
  const value = path.startsWith("/") ? path : `/${path}`;
  return `${origin.replace(/\/+$/, "")}${value}${value.endsWith("/") ? "" : "/"}`;
}

/** Collapse whitespace and cut on a word boundary, with an ellipsis. */
export function trimDescription(text: string, max = 160): string {
  const value = text.replace(/\s+/g, " ").trim();
  if (value.length <= max) return value;
  const cut = value.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  // toWellFormed: a cut through a surrogate pair must not reach the page as a lone surrogate.
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).toWellFormed().replace(/[\s,.;:–-]+$/, "")}…`;
}

/** `Rp350.000` for a whole-rupiah amount; null when the amount is unusable. */
export function formatPrice(amount: number): string | null {
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return `Rp${String(Math.round(amount)).replace(/\B(?=(?:\d{3})+$)/g, ".")}`;
}

export type ProductMode = "external" | "price" | "contact";

/** Which purchase area a product gets. `validatedUrl` must have passed `purchaseUrl()`. */
export function productMode(record: SiteRecord, validatedUrl: string | null): ProductMode {
  if (record.productType === "external") return validatedUrl === null ? "contact" : "external";
  const amount = record.price?.amount ?? 0;
  return record.productType === "simple" && record.purchasable === true && Number.isFinite(amount) && amount > 0
    ? "price" : "contact";
}

export const whatsappMessage = (title: string, url: string, language: Language): string =>
  language === "id"
    ? `Halo Gascomp, saya ingin memesan ${title}. ${url}`
    : `Hello Gascomp, I would like to order ${title}. ${url}`;

/** `number` must be 6 to 15 digits; anything else yields null. */
export function whatsappUrl(number: string | null, text?: string | null): string | null {
  if (number === null || !/^\d{6,15}$/.test(number)) return null;
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export const availabilityUrl = (inStock: boolean | null | undefined): string =>
  inStock === false ? "https://schema.org/OutOfStock" : "https://schema.org/InStock";

/** Local `/main-media/<sha>.webp` URL for an image, or null when unmapped. */
export function localImage(media: Readonly<Record<string, string>>, image: Image): string | null {
  const value = Object.hasOwn(media, image.src) ? media[image.src] : null;
  return isMediaPath(value) ? value : null;
}

const MONTHS: Record<Language, readonly string[]> = {
  id: ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};
const ISO = /^(\d{4}|[+-]\d{6})(?:-(\d{2})(?:-(\d{2}))?)?(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(?:[Zz]|([+-])(\d{2}):?(\d{2}))?)?$/;

/**
 * Milliseconds since the epoch for an ISO 8601 date or date-time; null for anything else,
 * including impossible dates. A date-time without offset is read as UTC, never as local time.
 */
export function parseIsoMs(text: string): number | null {
  const match = ISO.exec(text.trim());
  if (!match) return null;
  const n = (i: number, fallback = 0) => (match[i] === undefined ? fallback : Number(match[i]));
  const [year, month, day, hour, minute, second] = [n(1), n(2, 1), n(3, 1), n(4), n(5), n(6)] as const;
  const millis = Number((match[7] ?? "").slice(0, 3).padEnd(3, "0"));
  if (month < 1 || month > 12 || hour > 24 || minute > 59 || second > 59 ||
    (hour === 24 && (minute || second || millis))) return null;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (day < 1 || date.getUTCMonth() !== month - 1) return null;
  const offset = (n(9) * 60 + n(10)) * (match[8] === "-" ? -1 : 1);
  return date.getTime() + ((hour * 60 + minute - offset) * 60 + second) * 1000 + millis;
}

/** Long date in UTC: `29 September 2023`, or `September 29, 2023` in English. */
export function formatDate(iso: string | null, language: Language): string | null {
  const ms = iso ? parseIsoMs(iso) : null;
  if (ms === null) return null;
  const date = new Date(ms);
  const month = MONTHS[language][date.getUTCMonth()];
  return language === "id"
    ? `${date.getUTCDate()} ${month} ${date.getUTCFullYear()}`
    : `${month} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

/** Newest first; undated records last; ties broken by higher id. */
export function sortNewest(records: readonly SiteRecord[]): SiteRecord[] {
  const time = (record: SiteRecord) => (record.date ? parseIsoMs(record.date) : null) ?? -Infinity;
  return [...records].sort((a, b) => {
    const diff = time(b) - time(a);
    return diff === 0 || Number.isNaN(diff) ? b.id - a.id : diff;
  });
}

export type Page = { items: SiteRecord[]; total: number; page: number; pageCount: number };

/** Filter by title (case-insensitive substring) and cut one page; `page` is clamped to the range. */
export function paginate(records: readonly SiteRecord[], query: string, page: number, size = PAGE_SIZE): Page {
  const needle = query.trim().toLowerCase();
  const matches = needle ? records.filter((r) => r.title.toLowerCase().includes(needle)) : records;
  const pageCount = Math.max(1, Math.ceil(matches.length / size));
  const current = Math.min(Math.max(1, Math.trunc(page) || 1), pageCount);
  return { items: matches.slice((current - 1) * size, current * size), total: matches.length, page: current, pageCount };
}

/** Listing URL with optional `q` and `page` (page 1 is omitted). */
export function pageHref(path: string, query: string, page: number): string {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

/** The last item of a trail is the current page. */
export type Crumb = { name: string; path: string };

export function categoryTrail(category: Category, kind: "post" | "product", language: Language): Crumb[] {
  const [home, products, blog] = sections(language);
  return [home, kind === "product" ? products : blog, { name: category.name, path: category.path }];
}

export function recordTrail(record: SiteRecord, language: Language, kind: Kind = record.kind): Crumb[] {
  const [home, products, blog, guides] = sections(language);
  const first = record.categories.slice(0, 1).map(({ name, path }) => ({ name, path }));
  const current = { name: record.title, path: record.path };
  if (kind === "product") return [home, products, ...first, current];
  if (kind === "post") return [home, blog, ...first, current];
  if (kind === "guide") return [home, guides, current];
  return [home, current];
}

function sections(language: Language): [home: Crumb, products: Crumb, blog: Crumb, guides: Crumb] {
  const id = language === "id";
  return [
    { name: id ? "Beranda" : "Home", path: "/" },
    { name: id ? "Produk" : "Products", path: "/product/" },
    { name: "Blog", path: "/blog/" },
    { name: id ? "Edukasi" : "Guides", path: "/panduan-instalasi/" },
  ];
}
