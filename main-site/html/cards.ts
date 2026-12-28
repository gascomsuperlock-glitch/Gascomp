// Product, post and guide cards.

import { formatDate, localImage, trimDescription } from "../core/seo";
import type { Image, SiteRecord } from "../core/types";
import { text, type RenderCtx } from "./context";
import { attr, html, type Markup } from "./h";

export type CardOptions = {
  /** Show date and excerpt (posts and guides); products show only image and title. */
  showExcerpt?: boolean;
  /** Number of leading cards whose images load eagerly (above the fold). */
  eagerCount?: number;
  /**
   * Skip the scroll-reveal class. The search variant removes cards client-side, and a view
   * timeline on the survivors would replay the entrance for no reason.
   */
  noReveal?: boolean;
};

/** Image area of a card or hero: local media, else the `fallback` text. */
export function cardImage(ctx: RenderCtx, image: Image | null | undefined, fallback: string, eager: boolean): Markup {
  const src = image ? localImage(ctx.index.release.media, image) : null;
  return html`<div class="main-card-image">${src === null
    ? html`<span>${fallback}</span>`
    : html`<img src="${src}" alt="${image?.alt}" loading="${eager ? "eager" : "lazy"}" decoding="async">`}</div>`;
}

/** The card grid. Each card carries the `data-search-*` hooks that `/assets/site.js` filters. */
export function cards(ctx: RenderCtx, items: readonly SiteRecord[], options: CardOptions = {}): Markup {
  const { showExcerpt = false, eagerCount = 0, noReveal = false } = options;
  return html`<div class="main-cards" data-search-list>${items.map((item, index) => {
    const date = showExcerpt ? formatDate(item.date, ctx.language) : null;
    return html`<a class="${noReveal ? "main-card fx-lift" : "main-card fx-lift fx-rise"}" href="${item.path}" data-search-item data-search-text="${item.title}">
      ${cardImage(ctx, item.images[0], "GASCOMP", index < eagerCount)}
      <h3>${item.title}</h3>
      ${date !== null && html`<small class="main-card-meta"><time${attr("datetime", item.date)}>${date}</time></small>`}
      ${showExcerpt && item.excerpt !== "" && html`<p class="main-card-excerpt">${trimDescription(item.excerpt, 120)}</p>`}
      <span class="main-card-more">
      ${text(ctx, "Lihat selengkapnya", "View details")}${" "}
      <span class="main-card-arrow" aria-hidden="true">→</span></span></a>`;
  })}</div>`;
}
