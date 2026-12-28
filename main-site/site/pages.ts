// Which HTML files the site consists of, and their content.

import { isListing, listing, pageMeta } from "../core/metadata";
import type { BuildConfig, MainSiteIndex } from "../core/release";
import { paginate, resolveView, whatsappUrl, type View } from "../core/seo";
import type { SiteRecord } from "../core/types";
import { cards } from "../html/cards";
import { contactChannels } from "../html/contact";
import type { ListingMode, RenderCtx } from "../html/context";
import { documentPage, goneDocument, notFoundDocument } from "../html/document";
import type { Markup } from "../html/h";
import * as landing from "../html/landing";
import { renderView } from "../html/render";
import { sortedStrings } from "../lib/order";

/**
 * Which rendering of a path a file holds: the plain URL, listing page N >= 2 for `?page=N`, or
 * every item of a listing for a non-empty `?q=`, filtered in the browser.
 */
export type Variant = "plain" | "all" | number;

export type PagePlan = { path: string; view: View; variant: Variant };
export type PageFile = { file: string; html: string };

/** Paths that always render, even when no record exists there. */
const FIXED_PATHS = ["/", "/product/", "/blog/", "/panduan-instalasi/", "/kontak/", "/join-reseller/"];

/** Every page, ordered by path, then plain, numbered pages, all. Redirects have no page. */
export function planPages(index: MainSiteIndex): PagePlan[] {
  const plans: PagePlan[] = [];
  for (const path of sortedStrings(new Set([...index.paths, ...FIXED_PATHS]))) {
    const view = resolveView(index, path);
    if (!view || view.type === "redirect") continue;
    plans.push({ path, view, variant: "plain" });
    const records = isListing(view) ? listing(index, view, path, "id")?.records ?? [] : [];
    if (!records.length) continue;
    for (let page = 2; page <= paginate(records, "", 1).pageCount; page++) plans.push({ path, view, variant: page });
    plans.push({ path, view, variant: "all" });
  }
  return plans;
}

/** Output file relative to the docroot. Escapes are decoded, as the web server does for a URL. */
export function pageFile(path: string, variant: Variant): string {
  const parts = path.split("/").filter(Boolean).map((segment) => {
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      throw new Error(`Malformed escape in page path ${path}`);
    }
    if (decoded === "." || decoded === ".." || /[/\\\0]/.test(decoded)) throw new Error(`Unsafe page path ${path}`);
    return decoded;
  });
  return [...(variant === "plain" ? [] : ["_p", String(variant)]), ...parts, "index.html"].join("/");
}

export function renderPage(index: MainSiteIndex, config: BuildConfig, plan: PagePlan): string {
  const { path, view, variant } = plan;
  const ctx: RenderCtx = { index, config, language: "id" };
  const page = typeof variant === "number" ? variant : 1;
  const mode: ListingMode = variant === "all" ? { type: "all" } : { type: "page", page };
  const meta = pageMeta(index, config, "id", view, path, page, variant === "all");
  if (!meta) throw new Error(`No metadata for ${path}`);
  const slots: [Markup, Markup] = [landing.catalogHeader(ctx), landing.catalogFooter(ctx)];
  const body = renderView(ctx, view, path, mode, slots) ?? landingBody(ctx, view);
  if (!body) throw new Error(`No renderer for ${path}`);
  return documentPage(ctx, meta, path, body);
}

/** Views composed from the landing sections around shared cards and contact channels. */
function landingBody(ctx: RenderCtx, view: View): Markup | null {
  const products = (items: SiteRecord[]): Markup | null => items.length ? cards(ctx, items) : null;
  switch (view.type) {
    case "home":
      return landing.home(ctx, products(landing.homeProducts(ctx.index)));
    case "record":
      return landing.about(ctx, products(landing.aboutProducts(ctx.index)));
    case "channel": {
      const channels = contactChannels(ctx, whatsappUrl(ctx.config.whatsapp, "Halo Gascomp, saya ingin bertanya."));
      return view.channel === "reseller" ? landing.reseller(ctx, channels) : landing.contact(ctx, channels);
    }
    default:
      return null;
  }
}

export function errorPages(index: MainSiteIndex, config: BuildConfig): PageFile[] {
  const ctx: RenderCtx = { index, config, language: "id" };
  return [
    { file: "404.html", html: notFoundDocument(ctx) },
    { file: "410.html", html: goneDocument(ctx) },
  ];
}
