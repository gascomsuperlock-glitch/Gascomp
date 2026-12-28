import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { LANDING } from "../core/landing";
import { defaultConfig, MainSiteIndex, SOURCE, type BuildConfig } from "../core/release";
import { resolveView } from "../core/seo";
import { pageFile, renderPage } from "../site/pages";
import { EMPTY, raw } from "./h";
import {
  about, aboutProducts, catalogFooter, catalogHeader, contact, home, homeProducts, reseller, type LandingCtx,
} from "./landing";

const product = (id: number, category: string, more: object = {}) => ({
  id, kind: "product", path: `/produk/p${id}/`, slug: "s", title: `Produk ${id}`, date: null, modified: null,
  excerpt: "", nodes: [], forms: [], removed: {}, images: [],
  categories: [{ id: category.codePointAt(0), name: category, path: `/product-category/${encodeURIComponent(category)}/` }],
  ...more,
});

function context(records: object[] = [], language: "id" | "en" = "id"): LandingCtx {
  const index = MainSiteIndex.fromJson(JSON.stringify({
    version: 2, approved: true, source: SOURCE, builtAt: "2026-01-01T00:00:00.000Z",
    approval: { reviewDigest: "a".repeat(64), approvedAt: "2026-01-01T00:00:00.000Z" },
    records, retired: [], redirects: {}, media: {},
  }));
  return { index, language };
}

const hooks = (markup: { value: string }): string[] =>
  [...markup.value.matchAll(/data-landing="([^"]+)"/g)].map((match) => match[1]!);

describe("landing sections", () => {
  test("keep their order and leave out what the release cannot fill", () => {
    const ctx = context();
    expect(hooks(home(ctx, null))).toEqual(["hero", "about", "products", "difference", "help"]);
    expect(hooks(about(ctx, null))).toEqual(["hero", "service", "difference", "help"]);
    expect(hooks(reseller(ctx, EMPTY))).toEqual(["hero", "benefits", "perks", "channels"]);
    expect(hooks(contact(ctx, EMPTY))).toEqual(["hero", "contact-cards", "channels"]);
    expect(hooks(catalogHeader(ctx))).toEqual(["hero"]);
    expect(hooks(catalogFooter(ctx))).toEqual(["reseller-cta"]);
  });

  test("the home page takes cards or shows the empty state", () => {
    const ctx = context();
    expect(home(ctx, null).value).toContain('<p role="status" class="main-empty">');
    const filled = home(ctx, raw("<div>cards</div>")).value;
    expect(filled).toContain('<div>cards</div><p class="main-more">');
    expect(filled).not.toContain("main-empty");
  });

  test("an unmirrored picture leaves no image behind", () => {
    const ctx = context();
    for (const markup of [reseller(ctx, EMPTY), contact(ctx, EMPTY), catalogHeader(ctx)]) {
      expect(markup.value).not.toContain("<img");
      expect(markup.value).not.toContain("has-image");
    }
  });

  test("a mirrored picture reserves its size and caps its width", () => {
    const ctx = context();
    const local = `/main-media/${"b".repeat(64)}.webp`;
    ctx.index.release.media[LANDING.contact.hero.image.src] = local;
    const out = contact(ctx, EMPTY).value;
    expect(out).toContain('class="main-landing-hero-panel main-container has-image"');
    expect(out).toContain('style="aspect-ratio:307 / 368;--landing-max:399px"');
    expect(out).toContain(`<img src="${local}"`);
  });

  test("imported pictures cannot add styles", () => {
    const ctx = context([product(1, "Rak", { images: [{ src: "one", alt: "", height: "600;position:fixed" }] })]);
    ctx.index.release.media.one = `/main-media/${"c".repeat(64)}.webp`;
    expect(home(ctx, null).value).toContain("aspect-ratio:600 / 600");
    expect(home(ctx, null).value).not.toContain("position:fixed");
  });

  test("category tiles are sorted by name, lowercase first at a tie, and escaped", () => {
    const ctx = context([product(1, "b<"), product(2, "Alat"), product(3, "alat"), product(4, "Alat")]);
    const out = catalogHeader(ctx).value;
    expect([...out.matchAll(/<strong>([^<]*)<\/strong>/g)].map((match) => match[1])).toEqual(["alat", "Alat", "b&lt;"]);
    expect(out).toContain('<span class="main-landing-tile-blank" aria-hidden="true">A</span><strong>Alat</strong><small>2 produk</small>');
    expect(catalogHeader({ ...ctx, language: "en" }).value).toContain("<small>1 product</small>");
  });

  test("product picks are bounded", () => {
    const { index } = context(Array.from({ length: 10 }, (_, n) => product(n + 1, "Superlock")));
    expect(homeProducts(index).map((record) => record.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(index.categories.has("/product-category/Superlock/")).toBe(true);
    expect(aboutProducts(index)).toEqual([]);
    const lower = context(Array.from({ length: 5 }, (_, n) => product(n + 1, "superlock"))).index;
    expect(aboutProducts(lower).map((record) => record.id)).toEqual([1, 2, 3]);
  });
});

const DATA = resolve(import.meta.dir, "../../.data/main-site");
const REFERENCE = join(DATA, "reference-rust");
const variant: BuildConfig = { indexable: true, whatsapp: "628123456789", origin: "https://uji.example.test:8443" };
const builds: [name: string, data: string, config: BuildConfig][] = [
  ["real", DATA, defaultConfig()],
  ["fixture", join(REFERENCE, "fixture-data"), defaultConfig()],
  ["real-variant", DATA, variant],
  ["fixture-variant", join(REFERENCE, "fixture-data"), variant],
];

// The reference builds hold private content, so these tests only run where they exist.
for (const [name, data, config] of builds) {
  const present = existsSync(join(data, "release.json")) && existsSync(join(REFERENCE, name, "index.html"));
  describe.skipIf(!present)(`reference build ${name}`, () => {
    const load = () => {
      const index = MainSiteIndex.load(data);
      const render = (path: string) => renderPage(index, config, { path, view: resolveView(index, path)!, variant: "plain" });
      const read = (path: string) => readFileSync(join(REFERENCE, name, pageFile(path, "plain")), "utf8");
      return { index, render, read };
    };

    // Comparing as booleans keeps private content out of the test log.
    test.each(["/", "/kontak/", "/join-reseller/", "/about-us/"])("%s is identical", (path) => {
      const { index, render, read } = load();
      if (path === "/about-us/" && !index.byPath.has(path)) return;
      expect(render(path) === read(path)).toBe(true);
    });

    test("the catalogue header and footer are identical", () => {
      const { index, read } = load();
      const ctx: LandingCtx = { index, language: "id" };
      const page = read("/product/");
      expect(page.includes(`<main id="main-content">${catalogHeader(ctx).value}`)).toBe(true);
      expect(page.includes(`${catalogFooter(ctx).value}</main>`)).toBe(true);
    });
  });
}
