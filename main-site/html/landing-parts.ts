// Building blocks of the landing sections: pictures, heroes, split bands and category tiles.

import { pageTitle } from "../core/labels";
import type { LandingImage } from "../core/landing";
import type { MainSiteIndex } from "../core/release";
import { localImage } from "../core/seo";
import type { Image, Language } from "../core/types";
import { compareUtf8 } from "../lib/order";
import { EMPTY, html, type Markup, type Renderable } from "./h";

export type LandingCtx = {
  index: MainSiteIndex;
  /** Label language; the static site uses `id`. */
  language: Language;
};

/** Pick the Indonesian or English label. */
export const label = (ctx: LandingCtx, id: string, en: string): string => ctx.language === "id" ? id : en;

/** Landing pictures carry their source size; product pictures do not and are shown square. */
export type Picture = Image & Partial<Pick<LandingImage, "width" | "height">>;

/** Picture from local release media; nothing (no broken image) when it is not mirrored. */
export function landingImage(ctx: LandingCtx, picture: Picture, eager: boolean, extraClass = ""): Markup {
  const src = localImage(ctx.index.release.media, picture);
  if (src === null) return EMPTY;
  const { width = 600, height = 600 } = picture;
  // Several sources are small; showing them much larger than they are looks blurred. The
  // stylesheet combines this cap with each slot's own maximum width.
  const cap = picture.width === undefined ? "" : `;--landing-max:${Math.round(width * 1.3)}px`;
  const classes = `main-landing-media ${extraClass}`.trim();
  return html`<div class="${classes}" style="aspect-ratio:${width} / ${height}${cap}"><img src="${src}" alt="${picture.alt}" width="${width}" height="${height}" loading="${eager ? "eager" : "lazy"}" decoding="async"></div>`;
}

const hasLocal = (ctx: LandingCtx, picture: Picture | undefined): picture is Picture =>
  picture !== undefined && localImage(ctx.index.release.media, picture) !== null;

const actionRow = (actions: Renderable): Markup | null =>
  actions ? html`<div class="main-landing-actions">${actions}</div>` : null;

function crumbs(ctx: LandingCtx, path: string): Markup {
  const name = pageTitle(path, ctx.language, ctx.index.byPath.get(path)?.title ?? "Gascomp");
  return html`<nav class="main-breadcrumb main-landing-crumbs" aria-label="Breadcrumb"><ol>
    <li><a href="/">${label(ctx, "Beranda", "Home")}</a></li>
    <li><span aria-current="page">${name}</span></li></ol></nav>`;
}

export type Hero = {
  title: string;
  body: string;
  image?: Picture;
  /** Path of the breadcrumb, when the hero shows one. */
  trail?: string;
  dark?: boolean;
  actions?: Markup;
};

const heroCopy = (ctx: LandingCtx, { title, body, trail, actions }: Hero): Markup =>
  html`<div class="main-landing-hero-copy">${trail !== undefined && crumbs(ctx, trail)}<h1>${title}</h1><p>${body}</p>${actionRow(actions)}</div>`;

/** A wide photograph shipped with the site, unlike the pictures mirrored from the release media. */
export type Banner = {
  /** `[public path, width in pixels]` of every size, narrowest first; the widest is also `src`. */
  sources: readonly (readonly [path: string, width: number])[];
  /** Width and height of the widest file. */
  size: readonly [width: number, height: number];
  altId: string;
  altEn: string;
};

/**
 * Hero whose picture is a wide banner filling the whole section. From the desktop width on the
 * copy sits over the left, empty part of the photograph; below that the picture follows the copy,
 * edge to edge.
 */
export function bannerHero(ctx: LandingCtx, hero: Hero, banner: Banner): Markup {
  const [width, height] = banner.size;
  const src = banner.sources.at(-1)?.[0] ?? "";
  const srcset = banner.sources.map(([path, size]) => `${path} ${size}w`).join(", ");
  // The picture is cropped to a box less wide than the photograph, so it is drawn wider than the
  // viewport: about twice below 900px, up to a third more above.
  return html`<section data-landing="hero" class="main-landing-hero is-banner fx-stage fx-grid fx-glow">
    <div class="main-landing-hero-panel main-container">${heroCopy(ctx, hero)}</div>
    <div class="main-landing-banner"><img src="${src}" srcset="${srcset}" sizes="(max-width: 899px) 220vw, 135vw" alt="${label(ctx, banner.altId, banner.altEn)}" width="${width}" height="${height}" loading="eager" fetchpriority="high" decoding="async"></div></section>`;
}

export function hero(ctx: LandingCtx, content: Hero): Markup {
  const image = hasLocal(ctx, content.image) ? content.image : null;
  const tone = content.dark ? "is-dark fx-stage fx-grid fx-glow fx-glow-cyan fx-on-dark" : "fx-stage fx-grid fx-glow";
  // The glass frame needs the picture behind it to be visible, so it only exists with an image.
  return html`<section data-landing="hero" class="main-landing-hero ${tone}">
    <div class="main-landing-hero-panel main-container${image && " has-image"}">
    ${heroCopy(ctx, content)}
    ${image && html`<div class="main-landing-frame fx-glass">${landingImage(ctx, image, true, "main-landing-hero-art")}</div>`}
    </div></section>`;
}

export type Split = {
  title: Renderable;
  body: string;
  image?: Picture;
  flip?: boolean;
  dark?: boolean;
  eyebrow?: string;
  actions?: Markup;
};

export function splitBand(ctx: LandingCtx, { title, body, image, flip, dark, eyebrow, actions }: Split): Markup {
  const picture = hasLocal(ctx, image) ? image : null;
  const classes = ["main-landing-split", flip && "is-flipped", dark && "is-dark", picture && "has-image"]
    .filter(Boolean).join(" ");
  // Over the dark band the copy sits in a smoked-glass card.
  return html`<div class="${classes}">
    <div class="main-landing-split-copy${dark ? " fx-glass fx-on-dark" : ""}">
    ${eyebrow !== undefined && html`<p class="main-landing-eyebrow main-eyebrow">${eyebrow}</p>`}
    <h2>${title}</h2><p>${body}</p>${actionRow(actions)}</div>
    ${picture && landingImage(ctx, picture, false, "main-landing-split-art")}</div>`;
}

// Case-insensitive order, lowercase before uppercase at a tie. Characters are folded one by one so
// that the order does not depend on their position in the name.
const fold = (name: string): string => Array.from(name, (c) => c.toLowerCase()).join("");
const compareNames = (a: string, b: string): number => compareUtf8(fold(a), fold(b)) || compareUtf8(b, a);

/** Product categories as tiles, by name; nothing when there are none. */
export function categoryTiles(ctx: LandingCtx): Markup {
  const entries = [...ctx.index.categories.values()]
    .filter((entry) => entry.kind === "product")
    .sort((a, b) => compareNames(a.category.name, b.category.name));
  if (!entries.length) return EMPTY;
  // No `fx-lift`: its outline is a box, and the tile is a round picture with a caption; the
  // stylesheet lifts the circle instead.
  return html`<section data-landing="categories" class="main-landing-section">
    <h2>${label(ctx, "Kategori produk", "Product categories")}</h2>
    <ul class="main-landing-tiles">${entries.map(({ category: { name, path }, records }) => {
      const found = records.map((record) => record.images[0]).find((first) => hasLocal(ctx, first));
      // Imported data only supplies these two; sizes go into a style attribute.
      const image = found && { src: found.src, alt: found.alt };
      const count = records.length;
      return html`<li class="fx-rise"><a href="${path}" class="main-landing-tile">
        ${image ? landingImage(ctx, image, false) : html`<span class="main-landing-tile-blank" aria-hidden="true">${Array.from(name)[0]}</span>`}
        <strong>${name}</strong>
        <small>${count}${" "}${label(ctx, "produk", count === 1 ? "product" : "products")}</small></a></li>`;
    })}</ul></section>`;
}
