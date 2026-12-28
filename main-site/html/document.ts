// Full HTML documents: head metadata, chrome, stylesheet and script, plus the 404 and 410 answers.

import { ROBOTS_NOINDEX_NOFOLLOW, SITE_NAME, type PageMeta } from "../core/metadata";
import { chrome } from "./chrome";
import { text, type RenderCtx } from "./context";
import { html, type Markup } from "./h";

/** Stylesheets in cascade order; the build bundles the sources into this one file. */
export const STYLESHEETS = ["/assets/site.css"];

function head(meta: PageMeta): Markup {
  const { title, description, robots, canonical, ogType, image } = meta;
  return html`<meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title}</title>
    <meta name="description" content="${description}">
    ${robots !== null && html`<meta name="robots" content="${robots}">`}
    ${/* An empty canonical means the page has no URL of its own (the 404 page). */ ""}
    ${canonical !== "" && html`<link rel="canonical" href="${canonical}">`}
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    ${canonical !== "" && html`<meta property="og:url" content="${canonical}">`}
    <meta property="og:site_name" content="${SITE_NAME}">
    <meta property="og:locale" content="id_ID">
    <meta property="og:type" content="${ogType}">
    ${image !== null && html`<meta property="og:image" content="${image}">`}
    <meta name="twitter:card" content="summary">
    <meta name="twitter:title" content="${title}">
    <meta name="twitter:description" content="${description}">
    ${image !== null && html`<meta name="twitter:image" content="${image}">`}
    <link rel="icon" href="/favicon.ico" type="image/x-icon" sizes="16x16">
    <link rel="icon" href="/icon.svg" type="image/svg+xml" sizes="any">
    ${STYLESHEETS.map((href) => html`<link rel="stylesheet" href="${href}">`)}`;
}

const page = (ctx: RenderCtx, meta: PageMeta, current: string | null, body: Markup): string =>
  html`<!DOCTYPE html>
    <html lang="${ctx.language}" class="h-full antialiased">
      <head>${head(meta)}</head>
      <body>
        ${chrome(ctx, current, body)}
        <script src="/assets/site.js" defer></script>
      </body>
    </html>`.value;

/**
 * Full document around a page body (the content of `<main>`). `path` is the slashed request path,
 * used for the active navigation item.
 */
export const documentPage = (ctx: RenderCtx, meta: PageMeta, path: string, body: Markup): string =>
  page(ctx, meta, path, body);

/** The 404 document, always `noindex, nofollow`. */
export function notFoundDocument(ctx: RenderCtx): string {
  const meta: PageMeta = {
    title: `${text(ctx, "Halaman tidak ditemukan", "Page not found")} | ${SITE_NAME}`,
    description: text(
      ctx,
      "Produk, panduan, dan dukungan resmi Gascomp Superlock.",
      "Official Gascomp Superlock products, guides, and support.",
    ),
    canonical: "",
    robots: ROBOTS_NOINDEX_NOFOLLOW,
    ogType: "website",
    image: null,
  };
  const lead = text(
    ctx,
    "Alamat yang Anda buka tidak tersedia atau sudah dipindahkan. Silakan lanjut ke salah satu halaman berikut.",
    "The address you opened is not available or has moved. Please continue to one of these pages.",
  );
  return page(ctx, meta, null, html`<section class="main-section main-not-found fx-stage fx-grid fx-glow">
    <p class="main-eyebrow">404</p>
    <h1>${text(ctx, "Halaman tidak ditemukan", "Page not found")}</h1>
    <p class="main-lead">${lead}</p>
    <div class="main-actions">
      <a class="main-button" href="/">${text(ctx, "Beranda", "Home")}</a>
      <a class="main-button secondary" href="/product/">${text(ctx, "Katalog Produk", "Product Catalog")}</a>
      <a class="main-button secondary" href="/blog/">Blog</a>
    </div>
  </section>`);
}

/** The 410 answer for hosts that can only serve a file. Takes the context like its 404 twin. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const goneDocument = (_ctx: RenderCtx): string =>
  '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="robots" content="noindex">' +
  "<title>Gone</title></head><body>Gone</body></html>";
