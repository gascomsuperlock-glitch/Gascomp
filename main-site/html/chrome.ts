// Site chrome: skip link, header, main landmark and footer.

import { LANDING } from "../core/landing";
import { SUPPORT_URL, WARRANTY_URL } from "../core/seo";
import { text, type RenderCtx } from "./context";
import { attr, html, type Markup } from "./h";

/** Path of the logo copied next to the generated site. */
export const LOGO = "/gascomp-logo.png";

/** Path used for the `is-active` comparison: no query or fragment, one leading and trailing slash. */
function slashed(value: string): string | null {
  if (value === "") return null;
  const trimmed = value.split(/[?#]/, 1)[0]!.replace(/^\/+|\/+$/g, "");
  return trimmed === "" ? "/" : `/${trimmed}/`;
}

const navLinks = (ctx: RenderCtx): [href: string, label: string][] => [
  ["/", text(ctx, "Beranda", "Home")],
  ["/product/", text(ctx, "Produk", "Products")],
  ["/about-us/", text(ctx, "Tentang Kami", "About Us")],
  ["/join-reseller/", "Join Reseller"],
  ["/panduan-instalasi/", text(ctx, "Edukasi", "Guides")],
  ["/blog/", "Blog"],
];

const logo = (): Markup => html`<img src="${LOGO}" alt="Gascomp Superlock" width="180" height="48">`;

/**
 * The whole `div.main-website` around a page body. `current` is the request path for the active
 * navigation item (null on the 404 page).
 */
export function chrome(ctx: RenderCtx, current: string | null, body: Markup): Markup {
  const here = current === null ? null : slashed(current);
  const links = navLinks(ctx);
  const navigation = links.map(([href, label]) => {
    const active = href === here;
    return html`<a href="${href}"${attr("class", active ? "is-active" : null)}${attr("aria-current", active ? "page" : null)}>${label}</a>`;
  });
  // `/dll/` is redirected to the support centre by the server.
  const actions = html`<a class="main-button secondary" href="/dll/">${text(ctx, "Klaim Garansi", "Warranty Claim")}</a>
    <a class="main-button" href="/kontak/">${text(ctx, "Hubungi Kami", "Contact Us")}</a>`;
  const site = text(ctx, "Situs", "Site");
  const help = text(ctx, "Bantuan", "Help");
  const email = LANDING.contact.emails[0]!.text;
  return html`<div class="main-website">
    <a class="main-skip" href="#main-content">${text(ctx, "Langsung ke konten", "Skip to content")}</a>
    <header class="main-header fx-glass">
      <div class="main-header-inner">
        <a class="main-logo" href="/" aria-label="Gascomp Superlock">${logo()}</a>
        <nav class="main-desktop-nav" aria-label="${text(ctx, "Menu utama", "Main navigation")}">${navigation}</nav>
        <div class="main-header-actions">${actions}</div>
        <details class="main-mobile-nav">
          <summary aria-label="${text(ctx, "Buka menu", "Open menu")}">Menu</summary>
          <nav aria-label="${text(ctx, "Menu ponsel", "Mobile navigation")}">
            ${navigation}
            <div class="main-mobile-actions">${actions}</div>
          </nav>
        </details>
      </div>
    </header>
    <main id="main-content">${body}</main>
    <footer class="main-footer fx-stage fx-grid fx-on-dark">
      <div class="main-footer-grid">
        <div class="main-footer-brand">
          <a href="/" aria-label="Gascomp Superlock">${logo()}</a>
          <p>${LANDING.footer.tagline.text}</p>
          <address>
            ${LANDING.contact.address.text}
            <br>
            <a href="mailto:${email}">${email}</a>
          </address>
        </div>
        <nav aria-label="${site}">
          <p class="main-footer-title">${site}</p>
          ${links.map(([href, label]) => html`<a href="${href}">${label}</a>`)}
        </nav>
        <nav aria-label="${help}">
          <p class="main-footer-title">${help}</p>
          <a href="${SUPPORT_URL}">${text(ctx, "Pusat Bantuan", "Help Center")}</a>
          <a href="${WARRANTY_URL}">${text(ctx, "Klaim Garansi", "Warranty Claim")}</a>
          <a href="https://support.gascompsuperlock.com/service-center">Service Center</a>
          <a href="/kontak/">${text(ctx, "Hubungi Kami", "Contact Us")}</a>
        </nav>
        <nav aria-label="Legal">
          <p class="main-footer-title">Legal</p>
          <a href="/privacy-policy-2/">${text(ctx, "Kebijakan Privasi", "Privacy Policy")}</a>
          <a href="/data-deletion/">${text(ctx, "Penghapusan Data", "Data Deletion")}</a>
        </nav>
      </div>
      ${/* No year: the page is static and must not go stale. */ ""}
      <p class="main-footer-legal">© Gascomp Superlock</p>
    </footer>
  </div>`;
}
