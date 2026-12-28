// Landing page compositions: home, about, reseller, contact and the catalogue header and footer.
// Product cards and contact channels are passed in as ready-made markup.

import { LANDING } from "../core/landing";
import type { MainSiteIndex } from "../core/release";
import type { SiteRecord } from "../core/types";
import { html, type Markup } from "./h";
import {
  bannerHero, categoryTiles, hero, label, landingImage, splitBand,
  type Banner, type LandingCtx,
} from "./landing-parts";

export type { Banner, LandingCtx };

const SUPPORT_HOME = "https://support.gascompsuperlock.com/";
const SERVICE_CENTER = "https://support.gascompsuperlock.com/service-center";
const WHATSAPP_PHONE = "https://wa.me/6285283841315";
const SUPERLOCK_CATEGORY = "/product-category/superlock/";

export const HOME_PRODUCT_COUNT = 8;
export const ABOUT_PRODUCT_COUNT = 3;

/**
 * Picture of the home hero. The owner supplied it to replace the imported regulator picture, which
 * `LANDING.home.hero.image` still records and the catalogue hero keeps showing.
 */
export const HOME_BANNER: Banner = {
  sources: [["/assets/img/hero-home-1280.webp", 1280], ["/assets/img/hero-home-1873.webp", 1873]],
  size: [1873, 569],
  altId: "Kompor gas tanam Gascomp dua tungku dengan panci stainless di meja dapur",
  altEn: "Gascomp two-burner built-in gas hob with a stainless steel pot on a kitchen counter",
};

/** The first products of the release, which the home page shows as cards. */
export const homeProducts = (index: MainSiteIndex): SiteRecord[] =>
  index.recordsOfKind("product").slice(0, HOME_PRODUCT_COUNT);

/** The Superlock products shown on the about page; empty when the category is missing. */
export function aboutProducts(index: MainSiteIndex): SiteRecord[] {
  const entry = index.categories.get(SUPERLOCK_CATEGORY);
  return entry?.kind === "product" ? entry.records.slice(0, ABOUT_PRODUCT_COUNT) : [];
}

function differenceBand(ctx: LandingCtx, { title, body, image }: typeof LANDING.home.difference): Markup {
  return html`<section data-landing="difference" class="main-landing-dark fx-stage fx-grid fx-glow fx-glow-cyan fx-on-dark">${splitBand(ctx, {
    title: title.text,
    body: body.text,
    image,
    dark: true,
    actions: html`<a class="main-button light" href="/kontak/">${label(ctx, "Hubungi Kami", "Contact Us")}</a>`,
  })}</section>`;
}

function helpSection(ctx: LandingCtx, guide: boolean): Markup {
  return html`<section data-landing="help" class="main-landing-help fx-stage fx-grid fx-glow">
    <h2>${label(ctx, "Bantuan untuk produk Anda", "Help with your product")}</h2>
    <p>${label(ctx, "Panduan, video, klaim garansi, dan tim dukungan Gascomp.", "Guides, videos, warranty claims, and Gascomp support.")}</p>
    <div class="main-landing-actions is-centered">
    <a class="main-button" href="${SUPPORT_HOME}">${label(ctx, "Buka Pusat Bantuan", "Open Help Center")}</a>
    ${guide && html`<a class="main-button secondary" href="/panduan-instalasi/">${label(ctx, "Panduan Instalasi", "Installation Guide")}</a>`}
    </div></section>`;
}

const channelsSection = (channels: Markup): Markup =>
  html`<section data-landing="channels" id="saluran" class="main-landing-section main-landing-channels"><div class="main-landing-channels-panel">${channels}</div></section>`;

/** Home page body; `productCards` shows `homeProducts`, null gives the empty state. */
export function home(ctx: LandingCtx, productCards: Markup | null): Markup {
  const { hero: intro, about, featured, difference } = LANDING.home;
  const product = ctx.index.recordsOfKind("product").find((record) => record.path === featured.productPath);
  return html`${bannerHero(ctx, {
    title: intro.title.text,
    body: intro.body.text,
    actions: html`<a class="main-button" href="/product/">${label(ctx, "Lihat Produk", "View Products")}</a>
      <a class="main-button secondary" href="/join-reseller/">${label(ctx, "Menjadi Reseller", "Become a Reseller")}</a>`,
  }, HOME_BANNER)}
  ${categoryTiles(ctx)}
  ${product && html`<section data-landing="featured" class="main-landing-section main-landing-featured">${splitBand(ctx, {
    // One gradient span around the whole name, so the text stays a single node.
    title: html`<span class="main-gradient-text">${featured.name.map((part) => part.text).join(" ")}</span>`,
    body: featured.body.text,
    image: product.images[0],
    flip: true,
    eyebrow: label(ctx, "Produk unggulan", "Featured product"),
    actions: html`<a class="main-button" href="${product.path}">${label(ctx, "Lihat Produk", "View Product")}</a>`,
  })}</section>`}
  <section data-landing="about" class="main-landing-section main-landing-intro fx-stage fx-dots">${splitBand(ctx, {
    title: about.title.text,
    body: about.body.text,
    actions: html`<a class="main-button secondary" href="/about-us/">${label(ctx, "Selengkapnya", "Read more")}</a>`,
  })}</section>
  <section data-landing="products" class="main-landing-section">
  <h2>${label(ctx, "Jelajahi produk kami", "Explore our products")}</h2>
  ${productCards
    ? html`${productCards}<p class="main-more"><a href="/product/">${label(ctx, "Lihat semua produk", "View all products")} →</a></p>`
    : html`<p role="status" class="main-empty">${label(ctx, "Belum ada produk yang tersedia.", "No products are available yet.")}</p>`}
  </section>
  ${differenceBand(ctx, difference)}
  ${helpSection(ctx, false)}`;
}

/** About page body; `superlockCards` shows `aboutProducts`, null hides the section. */
export function about(ctx: LandingCtx, superlockCards: Markup | null): Markup {
  const { hero: intro, service, difference } = LANDING.about;
  return html`${hero(ctx, { title: intro.title.text, body: intro.body.text, trail: "/about-us/", dark: true })}
  ${superlockCards && html`<section data-landing="products" class="main-landing-section"><h2>${label(ctx, "Produk Superlock", "Superlock products")}</h2>${superlockCards}</section>`}
  <section data-landing="service" class="main-landing-section main-landing-intro fx-stage fx-dots">${splitBand(ctx, {
    title: service.title.text,
    body: service.body.text,
    actions: html`<a class="main-button" href="${SERVICE_CENTER}">${label(ctx, "Lihat Service Center", "View Service Center")}</a>`,
  })}</section>
  ${differenceBand(ctx, difference)}
  ${helpSection(ctx, true)}`;
}

const CHECK_ICON = html`<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="11"></circle><path d="m7 12.5 3.2 3.2L17 9"></path></svg>`;

const PERK_ICONS = [
  // Discount tag
  "M4 4h8l8 8-8 8-8-8V4Zm4 4h.01",
  // Box
  "M3 7.5 12 3l9 4.5v9L12 21l-9-4.5v-9Zm0 0 9 4.5 9-4.5M12 12v9",
  // Megaphone
  "M4 10v4h3l8 4V6L7 10H4Zm14-1a4 4 0 0 1 0 6",
  // Shield
  "M12 3 4 6v6c0 4.5 3.2 7.8 8 9 4.8-1.2 8-4.5 8-9V6l-8-3Zm-3 9 2.5 2.5L15.5 9",
  // Calendar
  "M5 5h14v15H5V5Zm0 5h14M9 3v4m6-4v4",
  // Coin
  "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5v8m-2.5-6h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4",
];

/** Reseller page body; `channels` is the shared contact-channels block. */
export function reseller(ctx: LandingCtx, channels: Markup): Markup {
  const { hero: intro, benefits, perks } = LANDING.reseller;
  return html`${hero(ctx, {
    title: intro.title.text,
    body: intro.body.text,
    image: intro.image,
    trail: "/join-reseller/",
    actions: html`<a class="main-button" href="/kontak/">${label(ctx, "Hubungi Tim Kami", "Contact Our Team")}</a>`,
  })}
  <section data-landing="benefits" class="main-landing-section"><div class="main-landing-benefits"><div>
  <h2>${benefits.title.text}</h2>
  <ul class="main-landing-checks">${benefits.items.map((item) => html`<li>${CHECK_ICON}<span>${item.text}</span></li>`)}</ul></div>
  ${landingImage(ctx, benefits.image, false, "main-landing-split-art")}</div></section>
  <section data-landing="perks" class="main-landing-section">
  <h2>${perks.title.map((part) => part.text).join(" ")}</h2>
  <p class="main-lead">${perks.body.text}</p>
  <ul class="main-landing-perks">${perks.items.map((item, i) => html`<li class="fx-rise"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${PERK_ICONS[i % PERK_ICONS.length]}"></path></svg><strong>${item.text}</strong></li>`)}</ul></section>
  ${channelsSection(channels)}`;
}

const CONTACT_ICONS = {
  pin: "M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  envelope: "M4 6h16v12H4V6Zm0 1 8 6 8-6",
  phone: "M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2Z",
};

const contactCard = (icon: string, title: string, lines: Markup | Markup[]): Markup =>
  html`<li class="fx-glass fx-rise"><span class="main-landing-icon" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="${icon}"></path></svg></span><h2>${title}</h2>${lines}</li>`;

function contactCards(ctx: LandingCtx): Markup {
  const { address, emails, phone } = LANDING.contact;
  return html`<section data-landing="contact-cards" class="main-landing-section main-landing-contactband fx-stage fx-dots"><ul class="main-landing-contact">
    ${contactCard(CONTACT_ICONS.pin, label(ctx, "Alamat", "Address"), html`<p>${address.text}</p>`)}
    ${contactCard(CONTACT_ICONS.envelope, "Email", emails.map((email) => html`<p><a href="mailto:${email.text}">${email.text}</a></p>`))}
    ${contactCard(CONTACT_ICONS.phone, label(ctx, "WhatsApp / Telepon", "WhatsApp / Phone"), html`<p><a href="${WHATSAPP_PHONE}" rel="noopener noreferrer">${phone.text}</a></p>`)}
    </ul></section>`;
}

/** Contact page body; `channels` is the shared contact-channels block. */
export function contact(ctx: LandingCtx, channels: Markup): Markup {
  const { hero: intro } = LANDING.contact;
  return html`${hero(ctx, { title: intro.title.text, body: intro.body.text, image: intro.image, trail: "/kontak/" })}
  ${contactCards(ctx)}
  ${channelsSection(channels)}`;
}

/** Hero and category tiles above the catalogue grid (page 1, no search query). */
export function catalogHeader(ctx: LandingCtx): Markup {
  const { hero: intro } = LANDING.catalog;
  return html`${hero(ctx, { title: intro.title.text, body: intro.body.text, image: intro.image })}${categoryTiles(ctx)}`;
}

/** Reseller call-to-action band below the catalogue grid. */
export function catalogFooter(ctx: LandingCtx): Markup {
  return html`<section data-landing="reseller-cta" class="main-landing-linkband fx-stage">
    <h2>${LANDING.catalog.reseller.title.text}</h2>
    <div class="main-landing-actions"><a class="main-button light" href="/join-reseller/">${label(ctx, "Gabung Sekarang", "Join Now")}</a></div></section>`;
}
