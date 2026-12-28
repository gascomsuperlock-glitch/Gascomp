// Synthetic route inputs shared by the routing tests, and a helper that asks the resolver and
// the `.htaccess` simulator for the same answer.

import { expect } from "bun:test";
import { toHtaccess } from "./htaccess";
import { type Outcome, run } from "./htaccess-sim";
import type { RouteInputs, RouteManifest } from "./manifest";
import { type Decision, resolve } from "./resolve";

export const APEX = "gascompsuperlock.com";
export const SUPPORT = "https://support.gascompsuperlock.com";

export function sampleInputs(change: Partial<RouteInputs> = {}): RouteInputs {
  return {
    apexHost: APEX,
    indexable: false,
    pages: ["/", "/blog/", "/product/", "/produk/widget/", "/about-us/", "/kontak/"],
    ids: new Map([[7, "/produk/widget/"]]),
    redirects: new Map([["/panduan/old/", "/panduan-instalasi/"]]),
    retired: ["/spam-page/"],
    legacyUploads: [[String.raw`^/wp-content/uploads/2024/01/a\.png$`, "/main-media/abc.webp"]],
    paginated: new Map([["/blog/", 3], ["/category/news/", 2]]),
    searchable: ["/product/"],
    ...change,
  };
}

export const LISTING_FILES: ReadonlySet<string> = new Set([
  "index.html", "blog/index.html", "product/index.html", "_p/2/blog/index.html", "_p/3/blog/index.html",
  "_p/all/product/index.html",
]);

export function splitUrl(url: string): { path: string; query: string } {
  const mark = url.indexOf("?");
  return mark < 0 ? { path: url, query: "" } : { path: url.slice(0, mark), query: url.slice(mark + 1) };
}

export function outcomeOf(decision: Decision): Outcome {
  return decision.type === "redirect"
    ? { type: "redirect", status: decision.status, location: decision.location }
    : { type: "serve", file: decision.file, status: decision.status };
}

/**
 * A manifest with its rendered `.htaccess`. `decide` resolves one URL and asserts that the
 * simulator agrees under both environment naming models.
 */
export function bothSides(manifest: RouteManifest) {
  const htaccess = toHtaccess(manifest);
  function decide(url: string, files: ReadonlySet<string> = new Set(), host: string = APEX): Decision {
    const { path, query } = splitUrl(url);
    const decision = resolve(manifest, { host, path, query }, (file) => files.has(file));
    // Apache removes dot segments before rewriting; the simulator does not model that.
    if (!/\/\.\.?(\/|$)/.test(path)) {
      for (const prefixEnv of [true, false]) {
        expect({ url, prefixEnv, ...run(htaccess, host, path, query, files, prefixEnv) })
          .toEqual({ url, prefixEnv, ...outcomeOf(decision) });
      }
    }
    return decision;
  }
  return { manifest, htaccess, decide };
}
