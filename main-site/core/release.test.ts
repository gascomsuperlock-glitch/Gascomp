import { afterAll, expect, test } from "bun:test";
import { closeSync, existsSync, ftruncateSync, mkdtempSync, openSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  configFromEnv, dataDirFromEnv, defaultConfig, isMediaPath, isPath, MainSiteIndex, MAX_BYTES, MAX_NODE_DEPTH, parseOrigin,
  whatsappNumber,
} from "./release";

const hash = (c: string) => c.repeat(64);
const record = (id: number, kind: string, path: string, extra: object = {}) => ({
  id, kind, path, slug: "s", title: `T${id}`, date: null, modified: null, excerpt: "", nodes: [], forms: [],
  removed: {}, images: [], categories: [], ...extra,
});
const release = (records: unknown[] = [record(1, "post", "/a/")], extra: object = {}) => ({
  version: 2, approved: true, source: "https://gascompsuperlock.com", builtAt: "2026-01-01T00:00:00.000Z",
  approval: { reviewDigest: hash("a"), approvedAt: "2026-01-01T00:00:00.000Z" },
  records, retired: [], redirects: {}, media: {}, ...extra,
});
const load = (value: unknown) => MainSiteIndex.fromJson(JSON.stringify(value));
const rejects = (value: unknown, message: string) => expect(() => load(value)).toThrow(new Error(message));

test("indexes records, categories and renderable paths", () => {
  const post = [{ id: 3, name: "Dapur", path: "/category/dapur/" }];
  const shop = [{ id: 4, name: "Elektronik", path: "/product-category/elektronik/" }];
  const index = load(release([
    record(1, "post", "/a/", { date: "2024-01-01T00:00:00.000Z", categories: post }),
    record(2, "post", "/b/", { date: "2025-01-01T00:00:00.000Z", categories: post }),
    record(3, "post", "/c/", { categories: post }),
    record(4, "product", "/produk/x/", { categories: shop }),
    record(5, "product", "/produk/y/", { categories: shop }),
    record(6, "page", "/about-us/", { categories: [{ id: 5, name: "P", path: "/category/page/" }] }),
  ], { redirects: { "/moved/": "/b/" } }));
  expect(index.byId.get(2)?.path).toBe("/b/");
  expect(index.byPath.get("/c/")?.id).toBe(3);
  expect(index.categories.get("/category/dapur/")?.records.map((r) => r.id)).toEqual([2, 1, 3]);
  expect(index.categories.get("/product-category/elektronik/")?.records.map((r) => r.id)).toEqual([4, 5]);
  expect([...index.categories.keys()]).toEqual(["/category/dapur/", "/product-category/elektronik/"]);
  expect([...index.paths]).toEqual(["/a/", "/about-us/", "/b/", "/c/", "/category/dapur/",
    "/product-category/elektronik/", "/produk/x/", "/produk/y/"]);
  expect(index.recordsOfKind("product").map((r) => r.id)).toEqual([4, 5]);
  expect(index.resolveLink("https://gascompsuperlock.com/moved")).toBe("/b/");
});

test("rejects releases that break the header rules", () => {
  for (const extra of [
    { version: 1 }, { approved: false }, { source: "https://evil.test" }, { approval: undefined },
    { approval: { reviewDigest: "xyz", approvedAt: "x" } }, { approval: { reviewDigest: hash("a") } }, { builtAt: null }, { retired: "/gone/" }, { redirects: [] }, { media: null },
  ])
    rejects(release(undefined, extra), "Invalid release");
  rejects(release(Array.from({ length: 6001 }, (_, i) => record(i, "page", `/p${i}/`))), "Invalid release");
  rejects(null, "Invalid release");
  expect(() => MainSiteIndex.fromJson("{")).toThrow(/^Invalid release JSON: /);
});

test("rejects bad records", () => {
  const bad = (extra: object) => release([record(1, "post", "/a/", extra)]);
  for (const path of ["a/", "/a", "/a b/", "/a/../b/", "/a?x=1/", "//", "/a//b/", "/a\\b/", "/a\ufeffb/", "/a%0Ab/", "/a%7f/"])
    rejects(release([record(1, "post", path)]), "Invalid release record");
  for (const extra of [{ id: 1.5 }, { id: 2 ** 53 }, { kind: "video" }, { title: null }, { nodes: "x" },
    { nodes: [{ children: [{ text: 1 }] }] }, { images: null }, { forms: null }, { forms: [{}] },
    { forms: [{ fields: [{ name: "a", type: "text" }] }] }, { removed: [] }, { removed: { a: "1" } }, { inStock: 1 }])
    rejects(bad(extra), "Invalid release record");
  const nested = (depth: number): object => depth ? { tag: "p", children: [nested(depth - 1)] } : { text: "x" };
  expect(() => load(bad({ nodes: [nested(MAX_NODE_DEPTH)] }))).not.toThrow();
  rejects(bad({ nodes: [nested(MAX_NODE_DEPTH + 1)] }), "Invalid release record");
  rejects(bad({ images: [{ src: "a" }] }), "Invalid release record images");
  rejects(bad({ categories: [{ id: 1, name: "n", path: "n" }] }), "Invalid release record categories");
  for (const price of [{ amount: -1, currency: "IDR" }, { amount: "1", currency: "IDR" },
    { amount: 1, currency: "USD" }, { amount: 1, regular: "2", currency: "IDR" }])
    rejects(bad({ price }), "Invalid release record price");
  rejects(bad({ purchaseUrl: "https://s.shopee.co.id/a" }), "Invalid release record purchaseUrl");
  rejects(bad({ shortNodes: {} }), "Invalid release record shortNodes");
  rejects(release([record(1, "post", "/a/"), record(2, "post", "/a/")]), "Duplicate release record path");
});

test("rejects bad retired paths, redirects and media; accepts good ones", () => {
  rejects(release(undefined, { retired: ["nope"] }), "Invalid retired path");
  rejects(release(undefined, { redirects: { "/old/": "/missing/" } }), "Invalid redirect target");
  rejects(release(undefined, { redirects: { old: "/a/" } }), "Invalid redirect target");
  rejects(release(undefined, { redirects: { "/a/": "/a/" } }), "Redirect source is a live record");
  rejects(release(undefined, { media: { x: "https://evil.test/a.webp" } }), "Invalid local media mapping");
  const product = record(1, "product", "/p/", {
    price: { amount: 100, regular: 150, currency: "IDR" }, purchaseUrl: "https://s.shopee.co.id/a",
  });
  expect(() => load(release([product], {
    retired: ["/gone/"], redirects: { "/old/": "/p/" }, media: { x: `/main-media/${hash("b")}.webp` },
  }))).not.toThrow();
});

test("path helpers", () => {
  expect(["/", "/a/", "/a.b/c/"].every(isPath)).toBe(true);
  expect(["", "/./", "/a/#/", 1, null].some(isPath)).toBe(false);
  expect(isMediaPath(`/main-media/${hash("0")}.webp`)).toBe(true);
  expect(isMediaPath(`/main-media/${hash("0")}.png`)).toBe(false);
});

test("WhatsApp numbers", () => {
  expect(whatsappNumber("+6281234567890")).toBe("6281234567890");
  expect(whatsappNumber(" 12345678 ")).toBe("12345678");
  for (const bad of ["", "1234567", "0812345678", "+0081234567", "1234567890123456", "62 812345678", "++628123456789"])
    expect([bad, whatsappNumber(bad)]).toEqual([bad, null]);
});

test("public origins", () => {
  expect(parseOrigin("https://gascompsuperlock.com/")).toBe("https://gascompsuperlock.com");
  expect(parseOrigin("HTTPS://Example.com:443")).toBe("https://example.com");
  expect(parseOrigin("http://localhost:3000")).toBe("http://localhost:3000");
  expect(parseOrigin("http://127.0.0.1:80")).toBe("http://127.0.0.1");
  expect(parseOrigin("https://a.test:08443")).toBe("https://a.test:8443");
  expect(parseOrigin("https://a.test:")).toBe("https://a.test");
  for (const bad of ["http://example.com", "https://user:pw@example.com", "https://example.com/path",
    "https://example.com/?x=1", "https://example.com#x", "ftp://example.com", "example.com", "https://",
    "https://exa mple.com", "https://\u212a.com", "https://example.com:abc", "https://example.com:65536"])
    expect(() => parseOrigin(bad)).toThrow(new Error("Invalid main site origin"));
});

test("build configuration from the environment", () => {
  expect(configFromEnv({})).toEqual(defaultConfig());
  expect(configFromEnv({ GASCOMP_MAIN_SITE_ORIGIN: "" })).toEqual(defaultConfig());
  expect(configFromEnv({
    GASCOMP_MAIN_SITE_INDEXABLE: "true", GASCOMP_MAIN_SITE_WHATSAPP: "+6281234567890",
    GASCOMP_MAIN_SITE_ORIGIN: "https://example.com/",
  })).toEqual({ indexable: true, whatsapp: "6281234567890", origin: "https://example.com" });
  expect(configFromEnv({ GASCOMP_MAIN_SITE_INDEXABLE: "1" }).indexable).toBe(false);
  expect(() => configFromEnv({ GASCOMP_MAIN_SITE_ORIGIN: "http://example.com" })).toThrow();
  expect(dataDirFromEnv({})).toBe(".data/main-site");
  expect(dataDirFromEnv({ GASCOMP_MAIN_SITE_DATA_DIR: "" })).toBe(".data/main-site");
  expect(dataDirFromEnv({ GASCOMP_MAIN_SITE_DATA_DIR: "/x" })).toBe("/x");
});

const dir = mkdtempSync(join(tmpdir(), "main-site-release-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("loads release.json from a directory", () => {
  const file = join(dir, "release.json");
  expect(() => MainSiteIndex.load(dir)).toThrow(`Cannot read ${file}: `);
  writeFileSync(file, JSON.stringify(release()));
  expect(MainSiteIndex.load(dir).release.records).toHaveLength(1);
  const text = Buffer.from(JSON.stringify(release([record(1, "post", "/a/", { title: "Caf\u00e9" })])));
  text[text.indexOf(0xc3)] = 0xff;
  writeFileSync(file, text);
  expect(() => MainSiteIndex.load(dir)).toThrow(`Cannot read ${file}: `);
  const handle = openSync(file, "r+");
  ftruncateSync(handle, MAX_BYTES + 1);
  closeSync(handle);
  expect(() => MainSiteIndex.load(dir)).toThrow(new Error("Release too large"));
});

const fixture = join(import.meta.dir, "../fixtures/site");

test("the committed synthetic release loads", () => {
  const index = MainSiteIndex.load(fixture);
  expect(index.release.records).toHaveLength(36);
  expect(Object.keys(index.release.redirects)).toHaveLength(1);
  expect(index.release.retired).toEqual(["/spam-contoh/"]);
  expect(index.categories.has("/product-category/aksesoris/selang/")).toBe(true);
});

const real = join(import.meta.dir, "../../.data/main-site");

test.skipIf(!existsSync(join(real, "release.json")))("the private release loads and indexes", () => {
  const index = MainSiteIndex.load(real);
  expect(index.paths.size).toBeGreaterThan(index.release.records.length);
  for (const [, { kind, records }] of index.categories) {
    expect(records.length).toBeGreaterThan(0);
    expect(records.every((r) => r.kind === kind)).toBe(true);
  }
});
