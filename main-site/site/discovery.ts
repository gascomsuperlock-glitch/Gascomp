// `sitemap.xml` and `robots.txt`.

import type { BuildConfig, MainSiteIndex } from "../core/release";
import type { SiteRecord } from "../core/types";
import { compareUtf8 } from "../lib/order";

const ENTITIES: Readonly<Record<string, string>> = { "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" };

export const escapeXml = (text: string): string => text.replace(/[<>&"']/g, (c) => ENTITIES[c] ?? c);

const stamp = (record: SiteRecord): string | null => record.modified || record.date || null;

/**
 * Every record path that is neither retired nor redirected, in release order, followed by the
 * category paths that no record covers, dated by their newest record.
 */
export function sitemap(index: MainSiteIndex, config: BuildConfig): string {
  const { records, retired, redirects } = index.release;
  const excluded = new Set([...retired, ...Object.keys(redirects)]);
  const entries = new Map<string, string | null>();
  for (const record of records) if (!excluded.has(record.path)) entries.set(record.path, stamp(record));
  for (const record of records) {
    if (record.kind !== "product" && record.kind !== "post") continue;
    for (const { path } of record.categories) {
      if (excluded.has(path) || entries.has(path)) continue;
      const stamps = (index.categories.get(path)?.records ?? []).map(stamp).filter((value) => value !== null);
      entries.set(path, stamps.sort(compareUtf8).at(-1) ?? null);
    }
  }
  const urls = [...entries].map(([path, lastmod]) =>
    `<url><loc>${escapeXml(config.origin + path)}</loc>${lastmod ? `<lastmod>${escapeXml(lastmod)}</lastmod>` : ""}</url>`);
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>`;
}

/** Closed unless the site may be indexed. */
export const robots = (config: BuildConfig): string => config.indexable
  ? `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api\nDisallow: /site/\nSitemap: ${config.origin}/sitemap.xml\n`
  : "User-agent: *\nDisallow: /\n";
