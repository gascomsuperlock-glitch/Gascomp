import { expect, test } from "bun:test";
import { isListing, listing, pageMeta } from "./metadata";
import { defaultConfig, MainSiteIndex } from "./release";
import { resolveView } from "./seo";
import type { SiteRecord } from "./types";

const image = `/main-media/${"c".repeat(64)}.webp`;
const record = (id: number, extra: Partial<SiteRecord>): SiteRecord => ({
  id, kind: "post", path: `/r${id}/`, slug: `r${id}`, title: `Judul ${id}`, date: null, modified: null,
  excerpt: "", nodes: [], forms: [], removed: {}, images: [], categories: [], ...extra,
});
const news = { id: 9, name: "Kabar", path: "/category/kabar/" };
const index = new MainSiteIndex({
  version: 2, approved: true, source: "https://gascompsuperlock.com", builtAt: "",
  approval: { reviewDigest: "a".repeat(64), approvedAt: "" }, retired: [],
  redirects: { "/old/": "/r1/" }, media: { one: image },
  records: [
    record(1, { excerpt: "  Ringkasan \n satu ", categories: [news], images: [{ src: "one", alt: "" }],
      date: "2024-01-01T00:00:00Z" }),
    record(2, { categories: [news], date: "2025-01-01T00:00:00Z", images: [{ src: "x", alt: "" }, { src: "one", alt: "" }] }),
    record(3, { kind: "page", path: "/kontak/", excerpt: "residu halaman" }),
    record(4, { kind: "product", path: "/produk/a/", categories: [{ id: 1, name: "Rak", path: "/product-category/rak/" }] }),
    record(5, { kind: "guide", path: "/panduan/g/" }),
  ],
});
const view = (path: string) => resolveView(index, path)!;
const meta = (path: string, page = 1, search = false, indexable = false, language: "id" | "en" = "id") =>
  pageMeta(index, { ...defaultConfig(), indexable }, language, view(path), path, page, search);

test("listings hold their records in display order", () => {
  const of = (path: string) => listing(index, view(path), path, "id");
  expect(of("/blog/")).toMatchObject({ title: "Artikel Blog", noun: "post", trail: null });
  expect(of("/blog/")?.records.map((r) => r.id)).toEqual([2, 1]);
  expect(of("/product/")?.records.map((r) => r.id)).toEqual([4]);
  expect(of("/panduan-instalasi/")?.records.map((r) => r.id)).toEqual([5]);
  expect(of("/category/kabar/")).toMatchObject({ title: "Kabar", noun: "post" });
  expect(of("/category/kabar/")?.records.map((r) => r.id)).toEqual([2, 1]);
  expect(of("/product-category/rak/")?.trail?.map((c) => c.name)).toEqual(["Beranda", "Produk", "Rak"]);
  expect(of("/r1/")).toBeNull();
  expect(isListing(view("/blog/"))).toBe(true);
  expect(isListing(view("/kontak/"))).toBe(false);
});

test("head metadata of records, listings and the home page", () => {
  expect(meta("/r1/")).toEqual({
    title: "Judul 1 | Gascomp Superlock",
    description: "Ringkasan satu",
    canonical: "https://gascompsuperlock.com/r1/",
    robots: "noindex, follow",
    ogType: "article",
    image: `https://gascompsuperlock.com${image}`,
  });
  expect(meta("/r2/")?.image).toBeNull();
  expect(meta("/panduan/g/")?.ogType).toBe("article");
  expect(meta("/produk/a/")?.ogType).toBe("website");
  expect(meta("/")?.title).toBe("Gascomp Superlock");
  expect(meta("/category/kabar/")?.title).toBe("Kabar | Gascomp Superlock");
  expect(meta("/kontak/", 3)).toMatchObject({
    title: "Hubungi Kami | Gascomp Superlock",
    description: "Produk, panduan, dan dukungan resmi Gascomp Superlock.",
    canonical: "https://gascompsuperlock.com/kontak/",
    ogType: "website",
  });
  expect(meta("/r2/", 1, false, false, "en")?.description).toBe("Official Gascomp Superlock products, guides, and support.");
});

test("robots, paging and redirects", () => {
  expect(meta("/blog/", 2, false, true)).toMatchObject({ robots: null, canonical: "https://gascompsuperlock.com/blog/?page=2" });
  expect(meta("/blog/", 1, true, true)).toMatchObject({ robots: "noindex, follow", canonical: "https://gascompsuperlock.com/blog/" });
  expect(meta("/old/")).toBeNull();
});
