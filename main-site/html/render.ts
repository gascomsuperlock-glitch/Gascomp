// Which body a view gets.

import { listing } from "../core/metadata";
import type { View } from "../core/seo";
import type { SiteRecord } from "../core/types";
import type { ListingMode, RenderCtx } from "./context";
import type { Markup } from "./h";
import { listingView } from "./listing";
import { productView } from "./product";
import { articleView, infoView } from "./record";

/**
 * Body (the content of `<main>`) of a view. Null for the views the landing modules compose (home,
 * contact, reseller, about-us) and for redirects.
 *
 * `catalogSlots` are the landing header and footer of `/product/`; they are used only for the
 * unfiltered first page.
 */
export function renderView(
  ctx: RenderCtx,
  view: View,
  path: string,
  mode: ListingMode,
  catalogSlots: [Markup | null, Markup | null],
): Markup | null {
  switch (view.type) {
    case "home":
    case "channel":
    case "redirect":
      return null;
    case "record":
      return recordBody(ctx, view.record, path);
    default: {
      const content = listing(ctx.index, view, path, ctx.language);
      if (!content) return null;
      const landing = view.type === "catalog" && mode.type === "page" && mode.page <= 1;
      const [header, footer] = landing ? catalogSlots : [null, null];
      return listingView(ctx, content, path, mode, header, footer);
    }
  }
}

function recordBody(ctx: RenderCtx, record: SiteRecord, path: string): Markup | null {
  switch (record.kind) {
    case "product":
      return productView(ctx, record);
    case "post":
    case "guide":
      return articleView(ctx, record);
    case "page":
      return record.path === "/about-us/" ? null : infoView(ctx, record, path);
  }
}
