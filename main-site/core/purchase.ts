import { parseFragment } from "parse5";

/**
 * Validate a store link. Only the Gascomp Shopee shop is accepted: product URLs of shop
 * 780929103 and `s.shopee.co.id` short links, without credentials, port or fragment.
 */
export function purchaseUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  let decoded = "";
  for (const node of parseFragment(value).childNodes) {
    if (!("value" in node) || node.nodeName !== "#text") return null;
    decoded += node.value;
  }
  if (/[\u0000-\u0020\u007f\\]/u.test(decoded)) return null;
  // The host must be spelled out: URL parsing would also accept escaped or look-alike spellings.
  if (!/^https:\/\/(?:s\.)?shopee\.co\.id(?::443)?\//i.test(decoded)) return null;
  let url: URL;
  try {
    url = new URL(decoded);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return null;
  const product = url.hostname === "shopee.co.id" &&
    /(?:-i\.780929103\.\d+|\/product\/780929103\/\d+)\/?$/.test(url.pathname);
  const short = url.hostname === "s.shopee.co.id" && /^\/[A-Za-z0-9]+$/.test(url.pathname);
  return product || short ? url.href : null;
}
