// Listing page body: catalog, blog, guides and categories.

import type { Listing } from "../core/metadata";
import { pageHref, paginate, type Page } from "../core/seo";
import { cards } from "./cards";
import { text, type ListingMode, type RenderCtx } from "./context";
import { html, type Markup } from "./h";
import { breadcrumbs } from "./microdata";

/** Empty state and search placeholder per kind of item. */
const COPY = {
  product: {
    empty: ["Belum ada produk yang tersedia di bagian ini.", "No products are available in this section yet."],
    placeholder: ["Nama atau model produk", "Product name or model"],
  },
  post: {
    empty: ["Belum ada artikel yang tersedia.", "No articles are available yet."],
    placeholder: ["Judul artikel", "Article title"],
  },
  guide: {
    empty: ["Belum ada panduan yang tersedia.", "No guides are available yet."],
    placeholder: ["Judul panduan", "Guide title"],
  },
} as const;

/**
 * Breadcrumb, heading, search form, cards (or the empty state) and pagination. `header` replaces
 * breadcrumb and heading (a landing hero that carries the page `h1`); `footer` follows the section.
 * Mode `all` shows every item without pagination and adds the hidden `data-search-empty`
 * paragraph that the site script fills in.
 */
export function listingView(
  ctx: RenderCtx,
  listing: Listing,
  path: string,
  mode: ListingMode,
  header: Markup | null,
  footer: Markup | null,
): Markup {
  const all = mode.type === "all";
  const { items, page, pageCount }: Page = mode.type === "all"
    ? { items: listing.records, total: listing.records.length, page: 1, pageCount: 1 }
    : paginate(listing.records, "", mode.page);
  const options = { showExcerpt: listing.noun !== "product", eagerCount: 4, noReveal: all };
  const [emptyId, emptyEn] = COPY[listing.noun].empty;
  const [hintId, hintEn] = COPY[listing.noun].placeholder;
  return html`${header}
    <section class="main-section main-listing">
      ${header === null && html`<div class="main-listing-head fx-stage fx-dots fx-glow">
        ${listing.trail
          ? breadcrumbs(listing.trail)
          : html`<nav class="main-breadcrumb" aria-label="Breadcrumb">
            <a href="/">${text(ctx, "Beranda", "Home")}</a>
            ${" / "}
            ${listing.title}
          </nav>`}
        <h1>${listing.title}</h1>
      </div>`}
      ${listing.records.length > 0 && html`<form class="main-search" action="${path}" role="search">
        <label for="main-search">${text(ctx, "Cari", "Search")}</label>
        ${/* Decorative magnifier; the label and placeholder carry the meaning. */ ""}
        <svg class="main-search-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"></circle>
          <path d="m20 20-3.5-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path>
        </svg>
        <input id="main-search" name="q" value="" maxlength="80" placeholder="${text(ctx, hintId, hintEn)}">
        <button class="main-button">${text(ctx, "Cari", "Search")}</button>
      </form>`}
      ${items.length === 0
        ? html`<p class="main-empty" role="status">${text(ctx, emptyId, emptyEn)}</p>`
        : cards(ctx, items, options)}
      ${all && items.length > 0 && html`<p class="main-empty" role="status" data-search-empty hidden></p>`}
      ${pageCount > 1 && html`<nav class="main-pagination" aria-label="Pagination">
        ${page > 1
          ? html`<a rel="prev" href="${pageHref(path, "", page - 1)}">← ${text(ctx, "Sebelumnya", "Previous")}</a>`
          : html`<span></span>`}
        <span class="main-pagination-count">${page} / ${pageCount}</span>
        ${page < pageCount
          ? html`<a rel="next" href="${pageHref(path, "", page + 1)}">${text(ctx, "Berikutnya", "Next")} →</a>`
          : html`<span></span>`}
      </nav>`}
    </section>
    ${footer}`;
}
