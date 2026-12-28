import { describe, expect, test } from "bun:test";
import cases from "./fixtures/content-cases.json";
import { normalizeHtml, normalizeRecord, plainText, postCategory, safeUrl, sourcePath } from "./content";

const none = new Map();
const page = (overrides: object = {}) => ({
  id: 7, slug: "sample-page", link: "/sample-page/",
  title: { rendered: "Sample &amp; title" }, content: { rendered: "<p>Body text</p>" }, ...overrides,
});
const product = (overrides: object = {}) => ({
  id: 8, slug: "sample-item", permalink: "/product/sample-item/",
  name: "Sample item", description: "<p>Product body</p>", ...overrides,
});
const paragraph = (text: string) => ({ tag: "p", children: [{ text }] });

describe("recorded cases", () => {
  // Compared as JSON text, because key order is part of the record digest.
  test("html", () => {
    expect(cases.html.length).toBeGreaterThanOrEqual(20);
    for (const item of cases.html)
      expect([item.name, JSON.stringify(normalizeHtml(item.input))]).toEqual([item.name, JSON.stringify(item.expected)]);
  });

  test("records", () => {
    for (const item of cases.records) {
      const categories = new Map(item.categories as unknown as [number, never][]);
      const got = normalizeRecord(item.input, item.kind, categories);
      expect([item.name, JSON.stringify(got)]).toEqual([item.name, JSON.stringify(item.expected)]);
    }
  });

  test("urls", () => {
    for (const item of cases.urls) {
      expect([item.input, safeUrl(item.input, false)]).toEqual([item.input, item.link]);
      expect([item.input, safeUrl(item.input, true)]).toEqual([item.input, item.image]);
    }
  });
});

test("active HTML never enters the render tree", () => {
  const result = normalizeHtml(
    `<script>alert(1)</script><svg onload="alert(1)"><a>bad</a></svg><p style="background:url(x)" onclick="x()">Hello <b>world</b></p><form action="https://evil.test"><input type="hidden" value="secret"><input name="email" type="email" value="private" required></form>`,
  );
  expect(result.nodes).toEqual([{ tag: "p", children: [{ text: "Hello " }, { tag: "b", children: [{ text: "world" }] }] }]);
  expect(result.forms).toEqual([{ fields: [{ name: "email", type: "email", required: true }] }]);
  expect(JSON.stringify(result)).not.toMatch(/secret|private|evil|onclick|onload/);
});

test("unsafe URLs are refused", () => {
  for (const url of [
    "javascript:alert(1)", "data:text/html,x", "//evil.test/x", "https://gascompsuperlock.com.evil.test/",
    "https://gascompsuperlock.com@evil.test/", "https://gascompsuperlock.com:8443/", "/backup.sql", "/wp-admin/",
    "https://gascompsuperlock.com\\@evil.test/", "http://gascompsuperlock.com/page/",
  ])
    expect([url, safeUrl(url, false)]).toEqual([url, null]);
  for (const url of [
    "/wp-content/uploads/2026/01/logo.svg", "https://evil.test/track.png", "/other/a.png",
    "https://gascompsuperlock.com:443/wp-content/uploads/a.png", "http://gascompsuperlock.com:80/wp-content/uploads/a.png",
    "https://u:p@gascompsuperlock.com/wp-content/uploads/a.png", "ftp://gascompsuperlock.com/wp-content/uploads/a.png",
  ])
    expect([url, safeUrl(url, true)]).toEqual([url, null]);
  expect(safeUrl("http://www.gascompsuperlock.com/wp-content/uploads/sample.PNG?x=1#y", true))
    .toBe("https://gascompsuperlock.com/wp-content/uploads/sample.PNG");
  for (const value of ["https://wa.me/123", "/page/?preview=true", "/a%2fb/"]) expect(() => sourcePath(value)).toThrow();
});

test("lazy images fall back and rejections are counted per bounded host", () => {
  const result = normalizeHtml(
    `<img data-src="http://www.gascompsuperlock.com/wp-content/uploads/a.jpg"><img src="data:image/gif;base64,AAAA" data-src="https://evil.test/a.jpg" data-lazy-src="/wp-content/uploads/b.webp"><img srcset="https://evil.test/a.jpg 1x, /wp-content/uploads/c.avif 2x"><img src="https://evil.test/d.jpg" data-src="/wp-content/uploads/d.jpg">`,
  );
  expect(result.nodes.map((node) => node.src?.split("/").at(-1))).toEqual(["a.jpg", "b.webp", "c.avif"]);
  expect(result.removed).toEqual({ "image-url": 1, "image-host:https://evil.test": 1 });
  const many = Array.from({ length: 30 }, (_, i) => `<img src="https://tracker${i}.test/pixel.png">`).join("");
  const { removed } = normalizeHtml(
    `<img><img src="http://[invalid"><img src="https://tracker.test/x"><img src="https://tracker.test/y">${many}`,
  );
  expect(removed["image-url"]).toBe(34);
  expect(removed["image-host:invalid"]).toBe(2);
  expect(removed["image-host:https://tracker.test"]).toBe(2);
  expect(Object.keys(removed).filter((key) => key.startsWith("image-host:"))).toHaveLength(20);
});

test("injected blocks are removed, generic hiding styles are only flagged", () => {
  for (const marker of ['class="widget-so-news-block-extra"', "data-batch", 'style="left: -9999px"']) {
    const result = normalizeHtml(
      `<p>Before</p><div ${marker}><p>Hidden <a href="/sample/">link</a></p><form><input name="x"></form></div><p>After</p>`,
    );
    expect(result).toEqual({ nodes: [paragraph("Before"), paragraph("After")], removed: { "hidden-injection": 1 }, forms: [] });
  }
  for (const style of [
    "position:absolute;left:-2500px", "top: -1200px; POSITION: absolute !important", "display:none",
    "visibility: hidden", "font-size: 0px !important", "overflow: hidden; height: 0.0px",
  ]) {
    const result = normalizeHtml(`<p>Before</p><div style="${style}"><p>Guide</p></div>`);
    expect([style, result.nodes.length, result.removed]).toEqual([style, 2, { "hidden-style": 1 }]);
  }
  for (const style of [
    "position:absolute;left:-5px", "position:relative;top:-2000px", "left:-2000px", "height:0",
    "min-height:0;overflow:hidden", "--display:none", "display:block;visibility:visible",
  ])
    expect([style, normalizeHtml(`<p style="${style}">Visible</p>`).removed]).toEqual([style, {}]);
});

test("limits and protected content are refused", () => {
  expect(() => normalizeHtml("x".repeat(2_000_001))).toThrow("limit");
  expect(() => normalizeHtml(`${"<span>".repeat(100)}x${"</span>".repeat(100)}`)).toThrow("limit");
  expect(() => normalizeRecord({ id: 1, slug: "x", content: { protected: true } }, "page", none)).toThrow("Protected");
  expect(plainText("<p>a</p><p>b</p>")).toBe("a b");
});

test("records validate slugs, kinds and categories", () => {
  const category = postCategory({ id: 3, name: "Sample &amp; category", link: "/category/sample/" });
  const record = normalizeRecord(
    page({
      slug: "%E2%AA", date_gmt: "2026-01-02T03:04:05", modified_gmt: "2026-02-30T00:00:00",
      excerpt: { rendered: "<p> Short   <strong>summary</strong> </p>" }, categories: [3, 99],
      _embedded: { "wp:featuredmedia": [{ source_url: "/wp-content/uploads/sample.jpg", alt_text: "Cover" }] },
    }),
    "post",
    new Map([[3, category]]),
  );
  expect(record.date).toBe("2026-01-02T03:04:05.000Z");
  expect(record.modified).toBeNull();
  expect(record.excerpt).toBe("Short summary");
  expect(record.categories).toEqual([category]);
  expect(record.images).toEqual([{ src: "https://gascompsuperlock.com/wp-content/uploads/sample.jpg", alt: "Cover" }]);
  for (const slug of ["", "bad slug", "../x", "x".repeat(201)])
    expect(() => normalizeRecord(page({ slug }), "page", none)).toThrow("slug");
  expect(() => normalizeRecord(page(), "unknown", none)).toThrow("record");
  for (const term of [
    { id: 0, name: "x", link: "/x/" }, { id: 1, name: "", link: "/x/" }, { id: 1, name: "x", link: "https://evil.test/x/" },
  ])
    expect(() => postCategory(term)).toThrow();
});

test("excerpts end at a word boundary", () => {
  const long = (html: string) => normalizeRecord(page({ content: { rendered: html } }), "page", none).excerpt;
  const excerpt = long(`<p>${"sample ".repeat(60)}</p>`);
  expect(excerpt.length).toBeLessThanOrEqual(320);
  expect(excerpt).toEndWith("sample…");
  expect(long("x".repeat(400))).toBe("…");
});

test("product prices, purchase links and short descriptions", () => {
  const normalize = (overrides: object) => normalizeRecord(product(overrides), "product", none);
  const price = (amount: string, extra: object = {}) =>
    normalize({ prices: { price: amount, currency_code: "IDR", currency_minor_unit: 0, ...extra } }).price;
  expect(price("12500000", { regular_price: "15000000", currency_minor_unit: 2 }))
    .toEqual({ amount: 125000, regular: 150000, currency: "IDR" });
  expect(price("1000", { regular_price: "900" })).toEqual({ amount: 1000, regular: null, currency: "IDR" });
  for (const bad of [price("100", { currency_code: "USD" }), price("0"), price("9007199254740992"),
    price("101", { currency_minor_unit: 2 }), price("")])
    expect(bad).toBeNull();
  expect(normalize({ type: "external", add_to_cart: { url: "https://s.shopee.co.id/synthetic" } }).purchaseUrl)
    .toBe("https://s.shopee.co.id/synthetic");
  const item = normalize({
    description: "<div data-batch>Injected body</div>",
    short_description: '<img src="https://tracker.test/x"><form><input name="s" value="private-value"></form><p>Summary</p>',
  });
  expect(item.excerpt).toBe("Summary");
  expect(item.forms).toHaveLength(1);
  expect(item.removed).toEqual({ "hidden-injection": 1, form: 1, "image-url": 1, "image-host:https://tracker.test": 1 });
  expect(JSON.stringify(item)).not.toContain("private-value");
});
