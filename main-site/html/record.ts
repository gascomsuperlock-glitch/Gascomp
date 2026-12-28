// Article and information page bodies. The contact, reseller and about pages are composed by the
// landing modules.

import { pageTitle } from "../core/labels";
import { formatDate, localImage, recordTrail } from "../core/seo";
import type { SiteRecord } from "../core/types";
import { safeContent } from "./content";
import { text, type RenderCtx } from "./context";
import { html, type Markup } from "./h";
import { articleMicrodata, breadcrumbs } from "./microdata";

/** Blog post or guide: date, categories, featured image and body. */
export function articleView(ctx: RenderCtx, record: SiteRecord): Markup {
  const trail = recordTrail(record, ctx.language, record.kind === "guide" ? "guide" : "post");
  const image = record.images[0];
  const featured = image ? localImage(ctx.index.release.media, image) : null;
  const date = formatDate(record.date, ctx.language);
  // The header band carries the dotted pattern; the body below pulls the featured image up over
  // its lower edge.
  return html`<article class="main-section main-article" itemscope itemtype="https://schema.org/Article">
    <header class="main-article-head fx-stage fx-dots fx-glow">
      <div class="main-article-head-inner">
        ${breadcrumbs(trail)}
        ${articleMicrodata(record.title, record.date, record.modified, featured && `${ctx.config.origin}${featured}`)}
        <h1>${record.title}</h1>
        <p class="main-meta">
          ${date !== null && html`<time datetime="${record.date}">${date}</time>`}
          ${record.categories.map(({ path, name }) => html`<a href="${path}">${name}</a>`)}
        </p>
      </div>
    </header>
    <div class="main-article-body">
      ${featured !== null && html`<img class="main-featured" src="${featured}" alt="${image?.alt || record.title}" decoding="async">`}
      ${safeContent(ctx, record.nodes)}
    </div>
  </article>`;
}

/** Plain information page (privacy policy and similar). `path` picks the fixed page label. */
export function infoView(ctx: RenderCtx, record: SiteRecord, path: string): Markup {
  const title = pageTitle(path, ctx.language, record.title);
  return html`<section class="main-section main-info">
    <header class="main-article-head fx-stage fx-dots fx-glow">
      <div class="main-article-head-inner">
        <nav class="main-breadcrumb" aria-label="Breadcrumb">
          <a href="/">${text(ctx, "Beranda", "Home")}</a>
          ${" / "}
          ${title}
        </nav>
        <h1>${title}</h1>
      </div>
    </header>
    <div class="main-article-body">
      ${safeContent(ctx, record.nodes)}
    </div>
  </section>`;
}
