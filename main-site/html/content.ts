// Safe renderer of the imported content tree. The tree is data from `release.json`, so nothing is
// trusted: only allow-listed element names are written, every string is escaped, links resolve
// through the release or must point at a trusted external host, and images must be mapped to
// local media.

import { isMediaPath, MAX_NODE_DEPTH } from "../core/release";
import type { ContentNode } from "../core/types";
import type { RenderCtx } from "./context";
import { attr, escapeHtml, html, Markup, raw } from "./h";

/** Text-level and block elements that are removed when all their children are blank. */
const BLOCKS = ["p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "strong", "em", "b", "i"];
/** Page builders leave empty paragraphs behind, but empty table cells carry the layout. */
const ELEMENTS = new Set([...BLOCKS, "table", "thead", "tbody", "tr", "th", "td"]);
const BLANKABLE = new Set(BLOCKS);

const SOURCE_HOSTS = new Set(["gascompsuperlock.com", "www.gascompsuperlock.com"]);
const TRUSTED_HOSTS = new Set([
  ...SOURCE_HOSTS,
  "support.gascompsuperlock.com",
  "wa.me",
  "www.youtube.com",
  "youtube.com",
  "youtu.be",
  "www.instagram.com",
  "instagram.com",
  "www.facebook.com",
  "facebook.com",
  "shopee.co.id",
  "www.tokopedia.com",
  "tokopedia.com",
]);

// A hostile or runaway tree stops rendering.
const MAX_NODES = 40_000;

/** Text stays unescaped and apart from elements, so blank text can be told from markup. */
type Piece = string | Markup | null;

const isBlank = (piece: Piece): boolean => piece === null || (typeof piece === "string" && /^\s*$/.test(piece));

/** The body content of a record, wrapped in `<div class="migration-content">`. */
export function safeContent(ctx: RenderCtx, nodes: readonly ContentNode[]): Markup {
  let count = 0;
  const walk = (node: ContentNode, depth: number): Piece => {
    if (depth > MAX_NODE_DEPTH || ++count > MAX_NODES) return null;
    if (typeof node.text === "string") return node.text;
    const { tag } = node;
    if (typeof tag !== "string") return null;
    const children = (node.children ?? []).map((child) => walk(child, depth + 1));
    if (tag === "a") return link(ctx, node.href, children);
    if (tag === "img") return image(ctx, node);
    if (tag === "br") return raw("<br>");
    if (!ELEMENTS.has(tag) || (BLANKABLE.has(tag) && children.every(isBlank))) return null;
    // The page template owns the single <h1>; a legacy body heading becomes <h2>.
    const name = tag === "h1" ? "h2" : tag;
    return html`${raw(`<${name}>`)}${children}${raw(`</${name}>`)}`;
  };
  return html`<div class="migration-content">${nodes.map((node) => walk(node, 0))}</div>`;
}

function link(ctx: RenderCtx, href: string | undefined, children: Piece[]): Markup {
  if (typeof href === "string") {
    const internal = ctx.index.resolveLink(href);
    if (internal !== null) return html`<a href="${internal}">${children}</a>`;
    const external = externalHref(href);
    if (external !== null)
      return html`<a href="${external}" rel="noopener noreferrer" target="_blank">${children}</a>`;
  }
  // Unresolvable links to this site (or its legacy hosts) and unsafe links stay text.
  return html`<span>${children}</span>`;
}

function image(ctx: RenderCtx, { src, alt }: ContentNode): Markup | null {
  const remote = typeof src === "string" ? safeImageUrl(src) : null;
  const { media } = ctx.index.release;
  const local = remote !== null && Object.hasOwn(media, remote) ? media[remote] : null;
  if (!isMediaPath(local)) return null;
  return raw(`<img src="${escapeHtml(local)}"${attr("alt", alt ?? "")}` +
    ` loading="lazy" decoding="async" referrerpolicy="no-referrer">`);
}

const plausible = (value: string): boolean =>
  value.length <= 2048 && !/[\u0000-\u0020\u007f\\]/.test(value);

// ASCII only: Unicode case mapping would turn look-alike letters into trusted host names.
const asciiLower = (value: string): string => value.replace(/[A-Z]+/g, (upper) => upper.toLowerCase());

/**
 * Split `scheme://authority/rest`; `//host/...` is read as https. Null when there is no authority.
 * The host is checked as written, never after URL parsing could decode or map it.
 */
function splitAbsolute(value: string): { scheme: string; authority: string; rest: string } | null {
  const match = /^(?:([A-Za-z][A-Za-z0-9+.-]*):)?\/\/([^/?#]*)(.*)$/su.exec(value);
  if (!match) return null;
  return { scheme: asciiLower(match[1] ?? "https"), authority: match[2]!, rest: match[3]! };
}

/** Dot segments resolved and unsafe characters percent-encoded. `path` is empty or starts with `/`. */
const normalizePath = (path: string): string => new URL(`https://gascompsuperlock.com${path}`).pathname;

/**
 * `href` for a link to a trusted external host. Null when the link is unsafe or points at this
 * site's own hosts.
 */
function externalHref(value: string): string | null {
  const parts = plausible(value) ? splitAbsolute(value) : null;
  if (!parts || parts.scheme !== "https" || parts.authority.includes("@")) return null;
  // The default port is dropped; any other port is refused.
  const host = asciiLower(parts.authority.replace(/:443$/, ""));
  if (!TRUSTED_HOSTS.has(host) || SOURCE_HOSTS.has(host)) return null;
  const [, path, query, fragment] = /^([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/s.exec(parts.rest)!;
  let href = `https://${host}${normalizePath(path!)}`;
  if (query !== undefined) {
    // An empty query keeps its `?`, which `URL.search` would drop.
    href += `?${new URL(`https://gascompsuperlock.com/?${query}`).search.slice(1)}`;
  }
  if (fragment !== undefined)
    href += `#${fragment.replace(/["<>`]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
  return href;
}

/**
 * Media map key of an image: `https://gascompsuperlock.com` plus the normalized path, for raster
 * files under `/wp-content/uploads/` on the source host.
 */
function safeImageUrl(value: string): string | null {
  if (!plausible(value)) return null;
  let parts = splitAbsolute(value);
  if (!parts) {
    // A scheme without authority (`data:`, `javascript:`) is never an image source.
    if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(value)) return null;
    parts = { scheme: "https", authority: "gascompsuperlock.com", rest: value.startsWith("/") ? value : `/${value}` };
  }
  const { scheme, authority, rest } = parts;
  if ((scheme !== "http" && scheme !== "https") || !SOURCE_HOSTS.has(asciiLower(authority))) return null;
  const path = normalizePath(rest.split(/[?#]/, 1)[0]!);
  return path.startsWith("/wp-content/uploads/") && /\.(?:png|jpe?g|webp|gif|avif)$/i.test(path)
    ? `https://gascompsuperlock.com${path}`
    : null;
}
