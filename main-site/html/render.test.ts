import { describe, expect, test } from "bun:test";
import { pageMeta } from "../core/metadata";
import { defaultConfig, MainSiteIndex, type BuildConfig } from "../core/release";
import { resolveView } from "../core/seo";
import type { Kind, SiteRecord } from "../core/types";
import type { ListingMode, RenderCtx } from "./context";
import { documentPage, goneDocument, notFoundDocument } from "./document";
import { raw } from "./h";
import { renderView } from "./render";

const record = (id: number, kind: Kind, path: string, title: string, extra: Partial<SiteRecord> = {}): SiteRecord => ({
  id, kind, path, slug: path, title, date: "2024-05-01T00:00:00Z", modified: null, excerpt: "",
  nodes: [], forms: [], removed: {}, images: [], categories: [], ...extra,
});

function context(records: SiteRecord[], config: Partial<BuildConfig> = {}): RenderCtx {
  const index = new MainSiteIndex({
    version: 2, approved: true, source: "https://gascompsuperlock.com", builtAt: "",
    approval: { reviewDigest: "0".repeat(64), approvedAt: "" },
    records, retired: [], redirects: {}, media: {},
  });
  return { index, config: { ...defaultConfig(), ...config }, language: "id" };
}

function body(ctx: RenderCtx, path: string, mode: ListingMode = { type: "page", page: 1 }): string {
  return renderView(ctx, resolveView(ctx.index, path)!, path, mode, [null, null])!.value;
}

function page(ctx: RenderCtx, path: string): string {
  const view = resolveView(ctx.index, path)!;
  const meta = pageMeta(ctx.index, ctx.config, ctx.language, view, path, 1, false)!;
  return documentPage(ctx, meta, path, renderView(ctx, view, path, { type: "page", page: 1 }, [null, null])!);
}

const count = (text: string, part: string) => text.split(part).length - 1;

test("document shell, active navigation and escaped head", () => {
  const ctx = context([record(1, "page", "/privacy-policy-2/", "x"), record(2, "post", "/x/", '</title><script>"&')]);
  const html = page(ctx, "/privacy-policy-2/");
  expect(html).toStartWith('<!DOCTYPE html><html lang="id" class="h-full antialiased"><head><meta charset="utf-8">');
  expect(html).toEndWith('<script src="/assets/site.js" defer></script></body></html>');
  expect(html).toContain('<meta name="robots" content="noindex, follow">');
  expect(html).not.toContain("is-active");
  const post = page(ctx, "/x/");
  expect(post).toContain("<title>&lt;/title&gt;&lt;script&gt;&quot;&amp; | Gascomp Superlock</title>");
  expect(post).not.toContain("<script>");
  expect(count(post, "<h1>")).toBe(1);
});

test("navigation marks the current path", () => {
  const html = page(context([]), "/blog/");
  expect(count(html, '<a href="/blog/" class="is-active" aria-current="page">Blog</a>')).toBe(2);
});

describe("listings", () => {
  const posts = Array.from({ length: 15 }, (_, i) => record(i + 1, "post", `/p${i + 1}/`, `Post ${i + 1}`));
  const ctx = context(posts);

  test("paginates, and the search variant lists everything", () => {
    const first = body(ctx, "/blog/");
    expect(count(first, "data-search-item")).toBe(12);
    expect(count(first, "main-card fx-lift fx-rise")).toBe(12);
    expect(first).toContain('<a rel="next" href="/blog/?page=2">');
    expect(first).not.toContain("data-search-empty");

    const second = body(ctx, "/blog/", { type: "page", page: 2 });
    expect(count(second, "data-search-item")).toBe(3);
    expect(second).toContain('<a rel="prev" href="/blog/">');
    expect(second).toContain('<span class="main-pagination-count">2 / 2</span>');

    const all = body(ctx, "/blog/", { type: "all" });
    expect(count(all, "data-search-item")).toBe(15);
    expect(all).toContain('data-search-text="Post 7"');
    expect(all).toContain('<p class="main-empty" role="status" data-search-empty hidden></p>');
    expect(all).not.toContain("main-pagination");
    expect(all).not.toContain("fx-rise");
  });

  test("an empty listing has no search form", () => {
    const html = body(context([]), "/product/");
    expect(html).toContain('<p class="main-empty" role="status">Belum ada produk');
    expect(html).not.toContain("<form");
  });

  test("catalog slots replace the heading on the first page only", () => {
    const catalog = context([record(1, "product", "/produk/1/", "A")]);
    const view = resolveView(catalog.index, "/product/")!;
    const slots: [ReturnType<typeof raw>, ReturnType<typeof raw>] = [raw("<header-slot>"), raw("<footer-slot>")];
    const first = renderView(catalog, view, "/product/", { type: "page", page: 1 }, slots)!.value;
    expect(first).toStartWith("<header-slot><section");
    expect(first).toEndWith("</section><footer-slot>");
    expect(first).not.toContain("<h1>");
    const all = renderView(catalog, view, "/product/", { type: "all" }, slots)!.value;
    expect(all).not.toContain("slot");
    expect(all).toContain("<h1>");
  });
});

test("landing views and redirects have no body here", () => {
  const ctx = context([record(1, "page", "/about-us/", "About")]);
  for (const path of ["/", "/kontak/", "/join-reseller/", "/about-us/"])
    expect(renderView(ctx, resolveView(ctx.index, path)!, path, { type: "all" }, [null, null])).toBeNull();
  expect(renderView(ctx, { type: "redirect", target: "/" }, "/old/", { type: "all" }, [null, null])).toBeNull();
});

describe("product purchase areas", () => {
  const priced = record(1, "product", "/produk/1/", "Regulator", {
    productType: "simple", purchasable: true, inStock: false,
    price: { amount: 350000, regular: null, currency: "IDR" },
  });
  const external = record(2, "product", "/produk/2/", "Eksternal", {
    productType: "external", purchaseUrl: "https://evil.example/x",
  });

  test("price with a WhatsApp order", () => {
    const html = page(context([priced], { whatsapp: "628123456789" }), "/produk/1/");
    expect(html).toContain('<p class="main-price">Rp350.000</p>');
    expect(html).toContain('<meta itemprop="price" content="350000">');
    expect(html).toContain('<link itemprop="availability" href="https://schema.org/OutOfStock">');
    expect(html).toContain('<p class="main-stock" role="status">Stok sedang habis.</p>');
    expect(html).toContain('href="https://wa.me/628123456789?text=Halo%20Gascomp');
    expect(html).toContain('<div class="main-gallery-empty">GASCOMP</div>');
    expect(html).toContain('<a class="main-button secondary" href="/kontak/">');
  });

  test("no number, no order button", () => {
    expect(page(context([priced]), "/produk/1/")).not.toContain("wa.me");
  });

  test("a store link outside the Gascomp shop falls back to contact only", () => {
    const html = page(context([external]), "/produk/2/");
    expect(html).not.toContain("evil.example");
    expect(html).not.toContain("main-price");
    expect(html).toContain('<a class="main-button" href="/kontak/">');
  });
});

test("404 and 410 documents", () => {
  const ctx = context([]);
  const html = notFoundDocument(ctx);
  expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
  expect(html).toContain("<title>Halaman tidak ditemukan | Gascomp Superlock</title>");
  expect(html).not.toContain('rel="canonical"');
  expect(html).not.toContain("og:url");
  expect(html).not.toContain("is-active");
  expect(goneDocument(ctx)).toContain("<body>Gone</body>");
});
