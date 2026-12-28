// Product page body.

import { purchaseUrl } from "../core/purchase";
import {
  canonicalUrl, formatPrice, localImage, productMode, recordTrail, trimDescription, whatsappMessage, whatsappUrl,
} from "../core/seo";
import type { SiteRecord } from "../core/types";
import { safeContent } from "./content";
import { text, type RenderCtx } from "./context";
import { html, type Markup } from "./h";
import { breadcrumbs, offerMicrodata, productMicrodata } from "./microdata";

/** Gallery, title, categories, short description, price and purchase actions, long description. */
export function productView(ctx: RenderCtx, record: SiteRecord): Markup {
  const { media } = ctx.index.release;
  const { origin } = ctx.config;
  const buyUrl = purchaseUrl(record.purchaseUrl);
  const mode = productMode(record, buyUrl);
  const price = mode === "price" ? record.price : null;
  const priceText = price ? formatPrice(price.amount) : null;
  const order = whatsappUrl(
    ctx.config.whatsapp,
    whatsappMessage(record.title, canonicalUrl(origin, record.path), ctx.language),
  );
  const images = record.images.flatMap((image) => {
    const src = localImage(media, image);
    return src === null ? [] : [{ src, alt: image.alt || record.title }];
  });
  const first = images[0] ? `${origin}${images[0].src}` : null;
  const actions = html`
    ${mode === "external" && html`<a class="main-button" href="${buyUrl}" rel="noopener noreferrer">${text(ctx, "Beli di Shopee", "Buy on Shopee")}</a>`}
    ${mode === "price" && order !== null && html`<a class="main-button" href="${order}" rel="noopener noreferrer">${text(ctx, "Pesan lewat WhatsApp", "Order via WhatsApp")}</a>`}
    <a class="${mode === "contact" ? "main-button" : "main-button secondary"}" href="/kontak/">
    ${text(ctx, "Hubungi Kami", "Contact Us")}</a>`;
  return html`<section class="main-section main-product-page" itemscope itemtype="https://schema.org/Product">
    ${breadcrumbs(recordTrail(record, ctx.language, "product"))}
    ${productMicrodata(trimDescription(record.excerpt, 300), first)}
    <div class="main-product">
      <div class="main-gallery">
        ${images.length === 0
          ? html`<div class="main-gallery-empty">GASCOMP</div>`
          : images.map(({ src, alt }) => html`<img src="${src}" alt="${alt}" loading="lazy" decoding="async">`)}
      </div>
      <div class="main-product-info">
        <h1 itemprop="name">${record.title}</h1>
        ${record.categories.length > 0 && html`<p class="main-tags">
          ${record.categories.map(({ path, name }) => html`<a href="${path}">${name}</a>`)}
        </p>`}
        ${record.shortNodes?.length ? safeContent(ctx, record.shortNodes) : null}
        ${price && priceText !== null
          ? offerMicrodata(price.amount, record.inStock, origin, record.path, html`
            <p class="main-price">${priceText}</p>
            ${record.inStock === false && html`<p class="main-stock" role="status">${text(ctx, "Stok sedang habis.", "Out of stock.")}</p>`}
            <div class="main-actions">${actions}</div>`)
          : html`<div class="main-actions">${actions}</div>`}
        <p class="main-product-help">
          <a href="https://support.gascompsuperlock.com/" rel="noopener noreferrer">
            ${text(ctx, "Panduan dan bantuan", "Guides and support")}
          </a>
        </p>
      </div>
    </div>
    ${record.nodes.length > 0 && html`<div class="main-product-description">
      <h2>${text(ctx, "Deskripsi produk", "Product description")}</h2>
      ${safeContent(ctx, record.nodes)}
    </div>`}
  </section>`;
}
