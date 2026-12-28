// Request-to-page mapping: path decoding, legacy id redirects, listing contents and head metadata
// as plain data. All strings are plain text; the HTML layer escapes them.

import { pageTitle } from "./labels";
import type { BuildConfig, MainSiteIndex } from "./release";
import { canonicalUrl, categoryTrail, localImage, sortNewest, trimDescription, type Crumb, type View } from "./seo";
import type { Language, SiteRecord } from "./types";

export const SITE_NAME = "Gascomp Superlock";
export const ROBOTS_NOINDEX_NOFOLLOW = "noindex, nofollow";
export const ROBOTS_NOINDEX_FOLLOW = "noindex, follow";

export type PageMeta = {
  title: string;
  description: string;
  /** `?page=N` is appended for N >= 2 on listings. */
  canonical: string;
  /** Null means that no robots meta is emitted. */
  robots: string | null;
  ogType: "article" | "website";
  /** Absolute URL of the first mapped image, used for Open Graph and Twitter. */
  image: string | null;
};

export const isListing = (view: View): boolean =>
  view.type === "catalog" || view.type === "blog" || view.type === "guides" || view.type === "category";

export type Listing = {
  title: string;
  noun: "product" | "post" | "guide";
  /** In display order: posts and guides newest first. */
  records: SiteRecord[];
  /** Breadcrumb override (categories only). */
  trail: Crumb[] | null;
};

/** Listing content for catalog, blog, guides and category views; null for other views. */
export function listing(index: MainSiteIndex, view: View, path: string, language: Language): Listing | null {
  const title = pageTitle(path, language);
  switch (view.type) {
    case "catalog":
      return { title, noun: "product", records: index.recordsOfKind("product"), trail: null };
    case "blog":
      return { title, noun: "post", records: sortNewest(index.recordsOfKind("post")), trail: null };
    case "guides":
      return { title, noun: "guide", records: sortNewest(index.recordsOfKind("guide")), trail: null };
    case "category": {
      const { category, kind, records } = view.entry;
      return {
        title: category.name,
        noun: kind,
        records: kind === "post" ? sortNewest(records) : records,
        trail: categoryTrail(category, kind, language),
      };
    }
    default:
      return null;
  }
}

/**
 * Head metadata for a rendered view; null for a redirect, which renders no page. `page` only
 * counts on listings. `hasSearch` marks the `?q=` variant, which is always `noindex`.
 */
export function pageMeta(
  index: MainSiteIndex,
  config: BuildConfig,
  language: Language,
  view: View,
  path: string,
  page: number,
  hasSearch: boolean,
): PageMeta | null {
  if (view.type === "redirect") return null;
  const record = view.type === "record" || view.type === "channel" ? view.record : null;
  const generic = language === "id"
    ? "Produk, panduan, dan dukungan resmi Gascomp Superlock."
    : "Official Gascomp Superlock products, guides, and support.";
  // Legacy page excerpts are page-builder residue (form prompts, promotions, injected text), so
  // only posts, products and guides describe themselves.
  const own = record && record.kind !== "page" ? trimDescription(record.excerpt) : "";
  const name = view.type === "category" ? view.entry.category.name : pageTitle(path, language, record?.title);
  const first = record?.images[0];
  const image = first ? localImage(index.release.media, first) : null;
  const number = isListing(view) ? page : 1;
  return {
    title: view.type === "home" ? SITE_NAME : `${name} | ${SITE_NAME}`,
    description: own || generic,
    canonical: canonicalUrl(config.origin, path) + (number > 1 ? `?page=${number}` : ""),
    robots: hasSearch || !config.indexable ? ROBOTS_NOINDEX_FOLLOW : null,
    ogType: record?.kind === "post" || record?.kind === "guide" ? "article" : "website",
    image: image && `${config.origin}${image}`,
  };
}
