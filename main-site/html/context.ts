// What every render function needs besides the page itself.

import type { BuildConfig, MainSiteIndex } from "../core/release";
import type { Language } from "../core/types";

export type RenderCtx = {
  /** Indexed release: link resolution, media map, categories. */
  index: MainSiteIndex;
  /** Build settings: origin, WhatsApp number, indexing switch. */
  config: BuildConfig;
  /** Label language; the static site uses `id`. */
  language: Language;
};

/** Pick the Indonesian or English label. */
export const text = (ctx: RenderCtx, id: string, en: string): string => ctx.language === "id" ? id : en;

/**
 * Which slice of a listing to render: one page (1-based, clamped to the real range), or every
 * item without pagination, which is what `?q=` serves and `/assets/site.js` filters.
 */
export type ListingMode = { type: "page"; page: number } | { type: "all" };
