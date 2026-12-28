// schema.org microdata. JSON-LD would need an inline script, which the site rules forbid, so
// structure is attributes on elements.

import { availabilityUrl, canonicalUrl, type Crumb } from "../core/seo";
import { html, type Markup } from "./h";

/** Breadcrumb list; the last crumb is the current page. */
export function breadcrumbs(trail: readonly Crumb[]): Markup {
  return html`<nav class="main-breadcrumb" aria-label="Breadcrumb">
    <ol itemscope itemtype="https://schema.org/BreadcrumbList">
      ${trail.map((item, index) => html`<li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">
        ${index + 1 === trail.length
          ? html`<span itemprop="name" aria-current="page">${item.name}</span>`
          : html`<a itemprop="item" href="${item.path}"><span itemprop="name">${item.name}</span></a>`}
        <meta itemprop="position" content="${index + 1}">
      </li>`)}
    </ol>
  </nav>`;
}

/** Product properties; render inside an element with `itemscope` and the Product type. */
export function productMicrodata(description: string, image: string | null): Markup {
  return html`<span itemprop="brand" itemscope itemtype="https://schema.org/Brand" hidden>
      <meta itemprop="name" content="Gascomp">
    </span>
    ${description !== "" && html`<meta itemprop="description" content="${description}">`}
    ${image !== null && html`<link itemprop="image" href="${image}">`}`;
}

/** Offer wrapper; only render it when a price is actually displayed. */
export function offerMicrodata(
  amount: number,
  inStock: boolean | null | undefined,
  origin: string,
  path: string,
  children: Markup,
): Markup {
  return html`<div class="main-offer" itemprop="offers" itemscope itemtype="https://schema.org/Offer">
    <meta itemprop="priceCurrency" content="IDR">
    <meta itemprop="price" content="${amount}">
    <link itemprop="availability" href="${availabilityUrl(inStock)}">
    <link itemprop="url" href="${canonicalUrl(origin, path)}">
    ${children}
  </div>`;
}

/** Article properties; render inside an element with `itemscope` and the Article type. */
export function articleMicrodata(
  headline: string,
  published: string | null,
  modified: string | null,
  image: string | null,
): Markup {
  const changed = modified ?? published;
  return html`<meta itemprop="headline" content="${headline}">
    ${published ? html`<meta itemprop="datePublished" content="${published}">` : null}
    ${changed ? html`<meta itemprop="dateModified" content="${changed}">` : null}
    ${image !== null && html`<link itemprop="image" href="${image}">`}`;
}
