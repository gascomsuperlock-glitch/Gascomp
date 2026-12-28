import { expect, test } from "bun:test";
import { MainSiteIndex } from "./release";
import {
  availabilityUrl, canonicalUrl, categoryTrail, formatDate, formatPrice, localImage, pageHref, paginate, parseIsoMs,
  productMode, recordTrail, resolveView, sortNewest, trimDescription, whatsappMessage, whatsappUrl,
} from "./seo";
import type { SiteRecord } from "./types";

const record = (id: number, extra: Partial<SiteRecord> = {}): SiteRecord => ({
  id, kind: "post", path: `/r${id}/`, slug: `r${id}`, title: `Judul ${id}`, date: null, modified: null,
  excerpt: "", nodes: [], forms: [], removed: {}, images: [], categories: [], ...extra,
});

test("views prefer listings and channels over page records", () => {
  const index = new MainSiteIndex({
    version: 2, approved: true, source: "https://gascompsuperlock.com", builtAt: "",
    approval: { reviewDigest: "a".repeat(64), approvedAt: "" }, retired: [], media: {},
    redirects: { "/old/": "/about-us/", "/blog-lama/": "/blog/" },
    records: [
      record(1, { kind: "page", path: "/blog/" }),
      record(2, { kind: "page", path: "/about-us/" }),
      record(3, { kind: "page", path: "/kontak/" }),
      record(4, { kind: "product", path: "/p/", categories: [{ id: 1, name: "A", path: "/product-category/a/" }] }),
    ],
  });
  const type = (path: string) => resolveView(index, path)?.type ?? null;
  expect(["/", "/blog/", "/product/", "/panduan-instalasi/", "/about-us/", "/p/", "/product-category/a/"].map(type))
    .toEqual(["home", "blog", "catalog", "guides", "record", "record", "category"]);
  expect(resolveView(index, "/kontak/")).toMatchObject({ type: "channel", channel: "contact", record: { id: 3 } });
  expect(resolveView(index, "/join-reseller/")).toEqual({ type: "channel", channel: "reseller", record: null });
  expect(resolveView(index, "/old/")).toEqual({ type: "redirect", target: "/about-us/" });
  for (const path of ["/missing/", "/__proto__/", "constructor", "/about-us"]) expect(type(path)).toBeNull();
});

test("canonical URLs carry one trailing slash", () => {
  expect(canonicalUrl("https://x.id/", "/a")).toBe("https://x.id/a/");
  expect(canonicalUrl("https://x.id", "b/")).toBe("https://x.id/b/");
  expect(canonicalUrl("https://x.id///", "/")).toBe("https://x.id/");
});

test("descriptions collapse whitespace and cut on a word boundary", () => {
  expect(trimDescription("  a \n b\t c\u00a0\ufeff ")).toBe("a b c");
  expect(trimDescription("a\u0085b")).toBe("a\u0085b");
  const long = trimDescription("kata ".repeat(60));
  expect(long.endsWith("kata…")).toBe(true);
  expect(long.length).toBeLessThanOrEqual(160);
  expect(trimDescription("x".repeat(200))).toBe(`${"x".repeat(159)}…`);
  expect(trimDescription(`${"a".repeat(150)}, ${"b".repeat(30)}`)).toBe(`${"a".repeat(150)}…`);
  expect(trimDescription("abcdef", 6)).toBe("abcdef");
  expect(trimDescription("ab😀cd", 4)).toBe("ab\ufffd…");
});

test("prices are grouped rupiah, unusable amounts are refused", () => {
  expect([350000, 1234567.4, 999, 0.5, 1_250_000].map(formatPrice))
    .toEqual(["Rp350.000", "Rp1.234.567", "Rp999", "Rp1", "Rp1.250.000"]);
  for (const amount of [0, -1, Number.NaN, Infinity]) expect(formatPrice(amount)).toBeNull();
});


test("external products never show a price", () => {
  const price = { amount: 1000, regular: null, currency: "IDR" as const };
  const url = "https://s.shopee.co.id/a";
  const external = record(1, { productType: "external", price, purchasable: true });
  expect(productMode(external, url)).toBe("external");
  expect(productMode(external, null)).toBe("contact");
  const simple = record(1, { productType: "simple", price, purchasable: true });
  expect(productMode(simple, null)).toBe("price");
  for (const extra of [{ purchasable: false }, { price: null }, { price: { ...price, amount: 0 } }, { productType: "variable" }])
    expect(productMode({ ...simple, ...extra }, null)).toBe("contact");
});

test("WhatsApp message and link", () => {
  expect(whatsappMessage("Regulator", "https://x/", "id")).toBe("Halo Gascomp, saya ingin memesan Regulator. https://x/");
  expect(whatsappMessage("R", "u", "en")).toBe("Hello Gascomp, I would like to order R. u");
  expect(whatsappUrl("6281234567890", "Halo, Gascomp & co"))
    .toBe("https://wa.me/6281234567890?text=Halo%2C%20Gascomp%20%26%20co");
  expect(whatsappUrl("62812345", "")).toBe("https://wa.me/62812345");
  expect(whatsappUrl("62812345")).toBe("https://wa.me/62812345");
  for (const bad of [null, "12345", "1234567890123456", "+6281234567", "62 81234567", "62812345\n", "６２８１２３４５"])
    expect(whatsappUrl(bad, "x")).toBeNull();
});

test("availability defaults to in stock", () => {
  expect(availabilityUrl(false)).toBe("https://schema.org/OutOfStock");
  for (const value of [true, null, undefined]) expect(availabilityUrl(value)).toBe("https://schema.org/InStock");
});

test("only mapped local media becomes an image URL", () => {
  const good = `/main-media/${"a".repeat(64)}.webp`;
  const media = { a: good, b: "/main-media/short.webp", c: `/main-media/${"A".repeat(64)}.webp`, d: "https://evil/x.webp" };
  expect(localImage(media, { src: "a", alt: "" })).toBe(good);
  for (const src of ["b", "c", "d", "none", "__proto__", "toString"]) expect(localImage(media, { src, alt: "" })).toBeNull();
});

test("ISO dates", () => {
  expect(parseIsoMs("1970-01-01T00:00:01.5Z")).toBe(1500);
  expect(parseIsoMs("1970-01-01 00:00:01.123456z")).toBe(1123);
  expect(parseIsoMs("1970")).toBe(0);
  expect(parseIsoMs("1970-01-01T24:00Z")).toBe(86_400_000);
  expect(parseIsoMs("1970-01-01T07:00:00+0700")).toBe(0);
  expect(parseIsoMs("1970-01-01T00:00")).toBe(0);
  for (const bad of ["", "2025-02-29", "2025-13-01", "2025-01-00", "2025-01-01T24:00:01Z", "2025-01-01T12Z",
    "2025-01-01T00:00:00.Z", "2025-1-1", "bukan tanggal"])
    expect([bad, parseIsoMs(bad)]).toEqual([bad, null]);
});

// Open differences in the accepted range and surrounding whitespace.

test("long dates are shown in UTC", () => {
  expect(formatDate("2023-09-29T10:43:39.000Z", "id")).toBe("29 September 2023");
  expect(formatDate("2025-05-01T00:00:00.000Z", "id")).toBe("1 Mei 2025");
  expect(formatDate("2024-02-29", "id")).toBe("29 Februari 2024");
  expect(formatDate("2025-12-31T23:30:00-02:00", "id")).toBe("1 Januari 2026");
  expect(formatDate("2025-08-17T01:00:00Z", "en")).toBe("August 17, 2025");
  for (const value of [null, "", "x"]) expect(formatDate(value, "id")).toBeNull();
});

test("newest first, undated last, ties by higher id, input untouched", () => {
  const records = [
    record(1, { date: "2024-01-01T00:00:00.000Z" }), record(2), record(3, { date: "2025-01-01T00:00:00.000Z" }),
    record(4, { date: "2024-01-01T00:00:00.000Z" }), record(5, { date: "tidak sah" }),
  ];
  expect(sortNewest(records).map((r) => r.id)).toEqual([3, 4, 1, 5, 2]);
  expect(records[0]?.id).toBe(1);
});

test("pagination filters by title and clamps the page", () => {
  const records = Array.from({ length: 30 }, (_, i) => record(i + 1, { title: i % 2 ? `Gas ${i}` : `Kompor ${i}` }));
  expect(paginate(records, "", 1)).toMatchObject({ total: 30, page: 1, pageCount: 3 });
  expect(paginate(records, "", 99).items).toHaveLength(6);
  expect(paginate(records, "", -4).page).toBe(1);
  expect(paginate(records, "  GAS ", 1)).toMatchObject({ total: 15, pageCount: 2 });
  expect(paginate(records, "zzz", 5)).toEqual({ items: [], total: 0, page: 1, pageCount: 1 });
  expect(paginate([record(1, { title: "ΟΔΟΣ" })], "οδος", 1).total).toBe(1);
});

test("page links omit default parameters and use form encoding", () => {
  expect(pageHref("/blog/", "", 1)).toBe("/blog/");
  expect(pageHref("/blog/", "", 3)).toBe("/blog/?page=3");
  expect(pageHref("/product/", "gas lpg", 2)).toBe("/product/?q=gas+lpg&page=2");
  expect(pageHref("/product/", "é*-._~!'()", 1)).toBe("/product/?q=%C3%A9*-._%7E%21%27%28%29");
});

test("breadcrumb trails end at the current page", () => {
  const category = { id: 1, name: "Dapur", path: "/category/dapur/" };
  const product = record(9, { kind: "product", categories: [category, { id: 2, name: "B", path: "/b/" }] });
  const names = (trail: { name: string }[]) => trail.map((c) => c.name);
  expect(names(recordTrail(product, "id"))).toEqual(["Beranda", "Produk", "Dapur", "Judul 9"]);
  expect(names(recordTrail(product, "en", "post"))).toEqual(["Home", "Blog", "Dapur", "Judul 9"]);
  expect(names(recordTrail(product, "en", "guide"))).toEqual(["Home", "Guides", "Judul 9"]);
  expect(names(recordTrail(product, "id", "page"))).toEqual(["Beranda", "Judul 9"]);
  expect(names(recordTrail(record(1), "id"))).toEqual(["Beranda", "Blog", "Judul 1"]);
  expect(names(categoryTrail(category, "product", "id"))).toEqual(["Beranda", "Produk", "Dapur"]);
  expect(names(categoryTrail(category, "post", "en"))).toEqual(["Home", "Blog", "Dapur"]);
});
