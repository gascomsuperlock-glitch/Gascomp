import { expect, test } from "bun:test";
import { candidatePaths, internalPath, resolveInternalLink } from "./links";

test("internalPath normalizes accepted URLs and preserves percent encoding", () => {
  const cases: [string, string][] = [
    ["/", "/"], ["/sample", "/sample/"], ["/sample/", "/sample/"],
    ["/sample?view=small#section", "/sample/"], ["/sample#section?view=small", "/sample/"],
    ["/file.pdf?download=1", "/file.pdf"], ["/file.pdf/", "/file.pdf/"],
    ["/folder.ext/sample", "/folder.ext/sample/"], ["/caf%c3%a9/%41", "/caf%c3%a9/%41/"],
    ["/one/../sample", "/sample/"], ["/one/%2e%2e/sample", "/sample/"], ["/a/b/..", "/a/"],
    ["/../../x/", "/x/"], ["/a%2e%2e/b", "/a%2e%2e/b/"], ["/a^b{c}", "/a%5Eb%7Bc%7D/"],
    ["/é😀", "/%C3%A9%F0%9F%98%80/"], ["/a\u200bb", "/a%E2%80%8Bb/"],
    ["/sample?next=https://example.invalid/a", "/sample/"], ["/sample?value=%2f#%00", "/sample/"],
    [`/${"a".repeat(2047)}`, `/${"a".repeat(2047)}/`],
  ];
  for (const protocol of ["http", "https", "HTTPS"])
    for (const host of ["gascompsuperlock.com", "www.gascompsuperlock.com", "WWW.GASCOMPSUPERLOCK.COM"])
      cases.push([`${protocol}://${host}/sample?x=1#part`, "/sample/"], [`${protocol}://${host}`, "/"],
        [`${protocol}://${host}?x=1`, "/"]);
  for (const root of ["/wp-admin-example/", "/index.php-example/", "/nested/wp-content/"]) cases.push([root, root]);
  for (const [href, expected] of cases) expect([href, internalPath(href)]).toEqual([href, expected]);
});

test("internalPath rejects hostile URLs and WordPress infrastructure", () => {
  const cases = [
    "", "sample", "#part", "?p=12", "//evil.example/", "//gascompsuperlock.com/",
    "https://evil.example/", "https://gascompsuperlock.com.evil.example/",
    "https://gascompsuperlock.com@evil.example/", "https://user@gascompsuperlock.com/",
    "https://@gascompsuperlock.com/", "https://gascompsuperlock.com:443/", "http://gascompsuperlock.com:80/",
    "https://gascompsuperlock.com./", "https:///gascompsuperlock.com/", "ftp://gascompsuperlock.com/",
    "javascript:alert(1)", "data:text/plain,test", "mailto:test@example.invalid",
    "/a//b/", "https://gascompsuperlock.com//a", "/a/..//b", "/a\\b",
    "/has space", "/sample?has space", "/sample#has\nline", "/a\t", "/a\0", "/a\x7f", "/a\x85", "/a\u00a0",
    "/a\ufeff", `/${"a".repeat(2048)}`, "/a%2fb", "/a%2Fb", "/a%5cb", "/a%00b",
    "/index.php", "/index.PHP?x=1", "/index.php/", "/index.%70hp", "/%77p-admin/",
    "/one/../wp-admin/", "/one/%2e%2e/wp-json/",
  ];
  for (const root of ["wp-admin", "wp-json", "wp-includes", "wp-content"])
    cases.push(`/${root}`, `/${root}/`, `/${root}/child`, `/${root.toUpperCase()}/`,
      `https://gascompsuperlock.com/${root}/?x=1`);
  for (const href of cases) expect([href, internalPath(href)]).toEqual([href, null]);
});

test("candidatePaths returns ordered legacy and canonical candidates", () => {
  const cases: [string, ...string[]][] = [
    ["/sample/"], ["/"], ["/2023/05/12/sample/", "/sample/"], ["/2023/05/sample/", "/sample/"],
    ["/2023/05/12/caf%C3%A9/", "/caf%C3%A9/"], ["/2023/5/sample/"], ["/2023/05/12/nested/sample/"],
    ["/produk/", "/product/"], ["/shop/", "/product/"], ["/tentang-kami/", "/about-us/"],
    ["/hubungi-kami/", "/kontak/"], ["/join-gascomp/", "/join-reseller/"], ["/home/", "/"],
    ["/product/widget/", "/produk/widget/"], ["/product/widget/child/"], ["/tag/sample/", "/blog/"],
    ["/author/sample/posts/", "/blog/"], ["/tag/", "/blog/"], ["/tagged/sample/"],
  ];
  for (const [path, ...rest] of cases) expect(candidatePaths(path)).toEqual([path, ...rest]);
});

test("resolveInternalLink honors candidate order and follows only one redirect hop", () => {
  const cases: [string, string[], Record<string, string>, string | null][] = [
    ["/shop", ["/shop/", "/product/"], { "/shop/": "/product/" }, "/shop/"],
    ["/shop", ["/product/"], {}, "/product/"],
    ["/shop", ["/special/", "/product/"], { "/shop/": "/special/" }, "/special/"],
    ["/shop", ["/catalog/"], { "/product/": "/catalog/" }, "/catalog/"],
    ["/old", ["/new/"], { "/old/": "/new/" }, "/new/"],
    ["/old", ["/final/"], { "/old/": "/new/", "/new/": "/final/" }, null],
    ["/old", [], { "/old/": "/old/" }, null],
    ["/2023/05/12/sample?x=1#part", ["/sample/"], {}, "/sample/"],
    ["https://WWW.gascompsuperlock.com/product/widget", ["/produk/widget/"], {}, "/produk/widget/"],
    ["/tag/topic", ["/blog/"], {}, "/blog/"],
    ["/missing", ["/sample/"], {}, null],
    ["//evil.example/", ["/"], {}, null],
    ["/wp-admin/", ["/wp-admin/"], {}, null],
  ];
  for (const [href, paths, redirects, expected] of cases)
    expect([href, resolveInternalLink(href, { paths: new Set(paths), redirects })]).toEqual([href, expected]);
  expect(resolveInternalLink("/old", {
    paths: new Set(["/new/"]),
    redirects: Object.create({ "/old/": "/new/" }) as Record<string, string>,
  })).toBeNull();
});

test("random hostile input never throws and never yields an unsafe path", () => {
  let state = 0x12345678;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0);
  const alphabet = "/%?#:.@\\ abcXYZ0123456789\0\n\x7f\u0085\ud800\udfff";
  const index = { paths: new Set(["/", "/blog/"]), redirects: {} };
  for (let sample = 0; sample < 600; sample++) {
    let input = ["", "/", "https://gascompsuperlock.com/"][sample % 3]!;
    const length = random() % (sample % 2 ? 2200 : 30);
    for (let i = 0; i < length; i++) input += alphabet[random() % alphabet.length];
    const path = internalPath(input);
    candidatePaths(input);
    resolveInternalLink(input, index);
    if (path !== null) expect(path).toMatch(/^\/(?!.*(?:\/\/|%(?:2f|5c|00)))/i);
  }
});
