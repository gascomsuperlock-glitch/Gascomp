import { describe, expect, test } from "bun:test";
import { pageFacts } from "./page";

describe("pageFacts", () => {
  test("ignores empty input and parses fragments", () => {
    expect(pageFacts("")).toBeNull();
    expect(pageFacts("<p>x</p>")?.h1).toEqual([]);
  });

  test("reads title, canonical, robots, counts and the header navigation", () => {
    const facts = pageFacts(`\ufeff<!doctype html><html lang="id"><head><title> Halaman  Contoh </title>
<link rel="Canonical nofollow" href="https://example.test/c/"><meta name="Robots" content="noindex">
<script>window.bad = 1</script></head><body>
<nav><a href="/other/">Other</a></nav>
<header><nav><a href="/product/">Produk <script>x</script></a><a>Blog</a></nav></header>
<h1>Judul <b>Utama</b></h1><h2>A</h2><img src="/x.png"><template><h2>B</h2></template><form></form></body></html>`);
    expect(facts).toEqual({
      title: "Halaman Contoh",
      canonical: "https://example.test/c/",
      lang: "id",
      robots: "noindex",
      h1: ["Judul Utama"],
      h2Count: 2,
      navLinks: [{ text: "Produk", href: "/product/" }, { text: "Blog", href: "" }],
      formCount: 1,
      imageCount: 1,
    });
  });

  test("truncates long text without leaving half a surrogate pair", () => {
    expect(pageFacts(`<h1>${"a".repeat(299)}\u{1f600}</h1>`)?.h1).toEqual(["a".repeat(299)]);
  });
});
