// Legacy internal link normalization. No network access.

const ALIASES = new Map([
  ["/produk/", "/product/"],
  ["/shop/", "/product/"],
  ["/tentang-kami/", "/about-us/"],
  ["/hubungi-kami/", "/kontak/"],
  ["/join-gascomp/", "/join-reseller/"],
  ["/home/", "/"],
]);

function blockedPath(path: string): boolean {
  // Decode ASCII escapes for policy checks without changing the returned path.
  const inspected = path.replace(/%([0-9a-f]{2})/gi, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)));
  return /^\/wp-(?:admin|json|includes|content)(?:\/|$)/i.test(inspected) || /\.php\/?$/i.test(inspected);
}

/** Normalize an allowed legacy URL (same-site absolute URL or `/path`) to a slashed path. */
export function internalPath(href: string): string | null {
  if (href.length > 2048 || /[\s\p{Cc}\\]/u.test(href)) return null;
  let rawPath: string;
  if (href.startsWith("/") && !href.startsWith("//")) {
    rawPath = href.split(/[?#]/, 1)[0]!;
  } else {
    // Checking the original authority also rejects explicit default ports.
    const match = /^https?:\/\/(?:www\.)?gascompsuperlock\.com(?=\/|[?#]|$)([^?#]*)/i.exec(href);
    if (!match) return null;
    rawPath = match[1] || "/";
  }
  if (rawPath.includes("//") || /%(?:2f|5c|00)/i.test(rawPath) || blockedPath(rawPath)) return null;
  let path: string;
  try {
    path = new URL(rawPath, "https://gascompsuperlock.com").pathname;
  } catch {
    return null;
  }
  if (path.includes("//") || blockedPath(path)) return null;
  return path.endsWith("/") || /\/[^/]*\.[^/.]+$/.test(path) ? path : `${path}/`;
}

/** Candidate paths in legacy-first order; aliases are not recursive. */
export function candidatePaths(path: string): string[] {
  const candidates = [path];
  const dated = /^\/\d{4}\/\d{2}\/(?:\d{2}\/)?([^/]+)\/$/.exec(path);
  if (dated) candidates.push(`/${dated[1]}/`);
  const product = /^\/product\/([^/]+)\/$/.exec(path);
  if (product) candidates.push(`/produk/${product[1]}/`);
  const alias = ALIASES.get(path);
  if (alias) candidates.push(alias);
  if (/^\/(?:tag|author)\//.test(path)) candidates.push("/blog/");
  return [...new Set(candidates)];
}

/** Resolve only renderable paths, with at most one redirect per candidate. */
export function resolveInternalLink(
  href: string,
  { paths, redirects }: { paths: ReadonlySet<string>; redirects: Readonly<Record<string, string>> },
): string | null {
  const path = internalPath(href);
  if (path === null) return null;
  for (const candidate of candidatePaths(path)) {
    if (paths.has(candidate)) return candidate;
    const target = Object.hasOwn(redirects, candidate) ? redirects[candidate]! : null;
    if (target !== null && paths.has(target)) return target;
  }
  return null;
}
