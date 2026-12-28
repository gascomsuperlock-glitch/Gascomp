// Contact channels block.

import { SUPPORT_URL, WARRANTY_URL } from "../core/seo";
import { text, type RenderCtx } from "./context";
import { html, type Markup } from "./h";

/** WhatsApp (when configured), help center and warranty claim buttons. */
export function contactChannels(ctx: RenderCtx, whatsappUrl: string | null): Markup {
  return html`<section class="main-channels" aria-labelledby="main-channels-title">
    <h2 id="main-channels-title">${text(ctx, "Hubungi tim Gascomp", "Reach the Gascomp team")}</h2>
    <ul>
      ${whatsappUrl !== null && html`<li><a class="main-button" href="${whatsappUrl}" rel="noopener noreferrer">
        ${text(ctx, "Chat lewat WhatsApp", "Chat on WhatsApp")}</a></li>`}
      <li><a class="main-button secondary" href="${SUPPORT_URL}" rel="noopener noreferrer">
        ${text(ctx, "Buka Pusat Bantuan", "Open the Help Center")}</a></li>
      <li><a class="main-button secondary" href="${WARRANTY_URL}" rel="noopener noreferrer">
        ${text(ctx, "Klaim Garansi", "Warranty Claim")}</a></li>
    </ul>
  </section>`;
}
