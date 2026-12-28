import { describe, expect, test } from "bun:test";
import {
  bulkRows, compareOutcome, type Expected, expectedOutcome, liveDelta, parseEvidence, releaseIndex, sitePath,
} from "./ledger";

const ORIGIN = "https://gascompsuperlock.com";
const url = (path: string) => ({ url: `${ORIGIN}${path}` });
const request = (id: string, path: string, from: string | null = null) =>
  ({ kind: "request", resource_type: "document", transaction_id: id, redirected_from_transaction_id: from, url: url(path) });
const response = (id: string, path: string, status: number) =>
  ({ kind: "response", resource_type: "document", transaction_id: id, status, url: url(path) });

const HTML = `<!doctype html><html lang="id"><head><title>Halaman Contoh</title></head><body><h1>Judul</h1></body></html>`;

const evidence = (events: unknown[], html: string | null, finalUrl = `${ORIGIN}/contoh/`) => ({
  records: [{
    evidence_id: "ev-1",
    parameters: { start_url: { url: `${ORIGIN}/contoh/`, query: [] } },
    normalized_result: {
      completeness: { status: "complete" },
      events: { dropped: 0, items: events },
      steps: [{ after_url: { url: finalUrl }, artifacts: html === null ? {} : { dom: { value: { text: html } } } }],
    },
  }],
});

describe("parseEvidence", () => {
  test("reads a normal page", () => {
    const row = parseEvidence(evidence([request("r1", "/contoh/"), response("r1", "/contoh/", 200)], HTML), "page-contoh");
    expect(row).toMatchObject({
      name: "page-contoh", source: "rea", evidenceId: "ev-1", requested: { path: "/contoh/", query: "" },
      chain: [{ url: `${ORIGIN}/contoh/`, status: 200, location: null }],
      finalStatus: 200, crossOrigin: false, limitations: [], page: { title: "Halaman Contoh", lang: "id" },
    });
  });

  test("follows a redirect chain and reads Location", () => {
    const events = [
      request("r1", "/lama"),
      response("r1", "/lama", 301),
      { kind: "network-content", phase: "response", transaction_id: "r1", headers: { items: [{ name: "Location", value: `${ORIGIN}/contoh/` }] } },
      request("r2", "/contoh/", "r1"),
      response("r2", "/contoh/", 200),
      { kind: "request", resource_type: "script", transaction_id: "r3", url: url("/a.js") },
    ];
    const row = parseEvidence(evidence(events, HTML), "probe-lama");
    expect(row.chain.length).toBe(2);
    expect(row.chain[0]).toEqual({ url: `${ORIGIN}/lama`, status: 301, location: `${ORIGIN}/contoh/` });
    expect(row.finalStatus).toBe(200);
  });

  test("flags a cross-origin final URL", () => {
    const events = [request("r1", "/contoh/"), response("r1", "/contoh/", 200)];
    expect(parseEvidence(evidence(events, HTML, "https://support.gascompsuperlock.com/x/"), "x").crossOrigin).toBe(true);
  });

  test("tolerates missing DOM, missing responses and malformed input", () => {
    const row = parseEvidence(evidence([request("r1", "/contoh/")], null), "n");
    expect(row.page).toBeNull();
    expect(row.limitations).toContain("missing DOM");
    expect(row.limitations).toContain("missing document response");
    expect(row.finalStatus).toBeNull();
    for (const bad of [undefined, null, 5, "x", {}, { records: [] }, { records: [{}] },
      { records: [{ normalized_result: { events: 7 } }] }]) {
      const result = parseEvidence(bad, "bad");
      expect(result.limitations.length).toBeGreaterThan(0);
      expect(result.page).toBeNull();
    }
  });

  test("rebuilds the query from parameters", () => {
    const start = { url: `${ORIGIN}/`, query: [{ name: "p", value: { value: 12 } }, { name: "a b", value: {} }] };
    expect(parseEvidence({ records: [{ parameters: { start_url: start } }] }, "q").requested)
      .toEqual({ path: "/", query: "?p=12&a+b=" });
  });
});

test("bulkRows maps every record with a path", () => {
  const rows = bulkRows({ records: [{ id: 7, kind: "post", path: "/a/", title: "Judul A" }, { id: 9, kind: "post" }] });
  expect(JSON.stringify(rows)).toBe(JSON.stringify([
    { name: "post-7", source: "rest", note: "not REA Evidence", requested: { path: "/a/" }, expectedTitle: "Judul A", kind: "post" },
  ]));
  expect(bulkRows(null)).toEqual([]);
});

const record = (id: number, kind: string, path: string, title: string, categories: unknown[] = []) =>
  ({ id, kind, path, title, categories });
const index = releaseIndex({
  records: [
    record(1, "page", "/", "Beranda"),
    record(2, "page", "/blog/", "Blog"),
    record(3, "product", "/produk/alat/", "Alat Satu", [{ id: 1, name: "Alat", path: "/product-category/alat/" }]),
    record(4, "post", "/artikel-satu/", "Artikel Satu", [{ id: 2, name: "Berita", path: "/category/berita/" }]),
  ],
  retired: ["/spam-lama/", "/dll/"],
  redirects: { "/artikel-dobel/": "/artikel-satu/" },
});
const expected = (path: string, query = "") => expectedOutcome({ requested: { path, query } }, index);

describe("expectedOutcome", () => {
  test("follows the documented table", () => {
    expect(JSON.stringify(expected("/produk/alat/")))
      .toBe(`{"rule":"record","status":200,"canonical":"/produk/alat/","titleIncludes":"Alat Satu"}`);
    expect(expected("/")).toEqual({ rule: "record", status: 200, canonical: "/" });
    expect(expected("/artikel-dobel/")).toEqual({ rule: "release-redirect", status: 308, location: "/artikel-satu/" });
    expect(expected("/spam-lama/")).toEqual({ rule: "retired", status: 404 });
    const table: [string, number, string][] = [
      ["/shop/", 308, "/product/"], ["/tentang-kami/", 308, "/about-us/"], ["/hubungi-kami/", 308, "/kontak/"],
      ["/join-gascomp/", 308, "/join-reseller/"], ["/home/", 308, "/"], ["/tag/apa/", 308, "/blog/"],
      ["/author/admin/", 308, "/blog/"], ["/feed/", 308, "/blog/"], ["/product-tag/x/", 308, "/product/"],
      ["/brand/y/", 308, "/product/"], ["/product/alat/", 308, "/produk/alat/"], ["/blog/page/3/", 308, "/blog/?page=3"],
      ["/2020/01/02/artikel-satu/", 308, "/artikel-satu/"], ["/panduan/", 308, "/panduan-instalasi/"],
      ["/kategori/apa/", 308, "/panduan-instalasi/"], ["/panduan/contoh-copy-2/", 308, "/panduan-instalasi/"],
      ["/promo/", 307, "/product/"], ["/blog", 308, "/blog/"], ["/service-center", 308, "/service-center/"],
      ["/dll", 308, "/dll/"], ["/dll/", 308, "https://support.gascompsuperlock.com/klaim-garansi"],
      ["/gascomp-care/login/", 308, "https://support.gascompsuperlock.com/gascomp-care/login"],
    ];
    for (const [path, status, location] of table) expect(expected(path)).toMatchObject({ status, location });
  });

  test("handles ids, categories, gone and unknown paths", () => {
    expect(expected("/", "?p=004")).toEqual({ rule: "post-id", status: 308, location: "/artikel-satu/" });
    expect(expected("/", "?p=999").status).toBe(404);
    expect(expected("/", "?p=abc").rule).toBe("post-id-unknown");
    expect(expected("/", "?other=1").rule).toBe("record");
    expect(expected("/product-category/alat/").status).toBe(200);
    expect(expected("/category/berita/").rule).toBe("category");
    expect(expected("/wp-login.php").status).toBe(410);
    expect(expected("/wp-content/uploads/a.png")).toEqual({ rule: "unmodeled", status: null });
    expect(expected("/tidak-ada/")).toEqual({ rule: "unknown", status: 404 });
    expect(expected("/tanpa-garis", "?x=1").location).toBe("/tanpa-garis/?x=1");
  });
});

describe("compareOutcome", () => {
  test("compares status, location, canonical and title", () => {
    const wanted: Expected = { rule: "record", status: 200, canonical: "/a/", titleIncludes: "Halo  Dunia" };
    expect(compareOutcome(wanted, { status: 200, canonical: "https://x.test/a/", title: "halo dunia | Situs" }).ok).toBe(true);
    expect(compareOutcome(wanted, { status: 404, canonical: "/b/", title: "Lain" }).differences).toEqual([
      "status expected 200, got 404",
      "canonical expected /a/, got /b/",
      `title expected to include "Halo  Dunia", got "Lain"`,
    ]);
    const paged: Expected = { rule: "pagination", status: 308, location: "/blog/?page=2" };
    expect(compareOutcome(paged, { status: 308, location: "http://127.0.0.1:3200/blog/?page=2" }).ok).toBe(true);
    expect(compareOutcome(paged, {}).differences)
      .toEqual(["status expected 308, got none", "location expected /blog/?page=2, got none"]);
    expect(compareOutcome({ rule: "unmodeled", status: null }, { status: 500 }).ok).toBe(true);
    expect(compareOutcome(null, {}).ok).toBe(true);
  });

  test("another origin must match exactly", () => {
    const support = expected("/dll/");
    expect(compareOutcome(support, { status: 308, location: support.location }).ok).toBe(true);
    expect(compareOutcome(support, { status: 308, location: "https://evil.example/klaim-garansi" }).ok).toBe(false);
  });
});

test("liveDelta lists intentional differences", () => {
  const row = (status: number, path: string, location: string | null = null) => ({
    source: "rea", requested: { path: "/x/" }, chain: [{ status, location }], finalUrl: `${ORIGIN}${path}`,
  });
  const gone: Expected = { rule: "gone", status: 410 };
  const unknown: Expected = { rule: "unknown", status: 404 };
  const to = (location: string): Expected => ({ rule: "x", status: 308, location });
  const kept: Expected = { rule: "record", status: 200 };
  expect(liveDelta(row(301, "/"), unknown)).toContain("home page for /x/; new site answers 404");
  expect(liveDelta(row(200, "/x/"), unknown)).toStartWith("live rendered 200");
  expect(liveDelta(row(200, "/x/"), to("/blog/"))).toEndWith("redirects to /blog/");
  expect(liveDelta(row(301, "/blog/", `${ORIGIN}/blog/`), to("/blog/"))).toBeNull();
  expect(liveDelta(row(301, "/a/", `${ORIGIN}/a/`), to("/b/"))).toStartWith("live redirects");
  expect(liveDelta(row(200, "/x/"), kept)).toBeNull();
  expect(liveDelta(row(301, "/y/", `${ORIGIN}/y/`), kept)).toContain("live redirects /x/ to /y/; new site renders 200");
  expect(liveDelta(row(500, "/x/"), gone)).toEndWith("answers 410");
  expect(liveDelta(row(410, "/x/"), gone)).toBeNull();
  expect(liveDelta({ source: "rest" }, unknown)).toBeNull();
});

test("sitePath resolves against a placeholder origin", () => {
  expect(sitePath("/blog/?page=2")).toBe("/blog/?page=2");
  expect(sitePath("http://127.0.0.1:3200/a/?x=1")).toBe("/a/?x=1");
  expect(sitePath("")).toBeNull();
});
