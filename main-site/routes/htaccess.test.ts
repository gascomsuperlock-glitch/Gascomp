import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { buildManifest } from "./build";
import { toHtaccess } from "./htaccess";
import { directiveArguments, run } from "./htaccess-sim";
import type { RouteManifest } from "./manifest";
import { resolve } from "./resolve";
import { pcreRegExp } from "./text";
import { APEX, bothSides, LISTING_FILES, outcomeOf, sampleInputs, splitUrl } from "./test-sample";

/** Every regex of the file must compile without look-around or back-references. */
function checkedRegexes(htaccess: string): number {
  let checked = 0;
  for (const line of htaccess.split("\n")) {
    const [name, first = "", second = ""] = directiveArguments(line);
    const pattern = name === "RewriteRule" ? first : name === "RewriteCond" && second !== "-f" ? second : null;
    if (pattern === null) continue;
    expect(pattern).not.toMatch(/\(\?[=!<]|\\[1-9]/);
    expect(() => pcreRegExp(pattern.replace(/^!/, ""), false)).not.toThrow();
    checked++;
  }
  return checked;
}

describe("generated text", () => {
  const text = toHtaccess(buildManifest(sampleInputs()));

  test("is deterministic and uses only directives shared hosting allows", () => {
    expect(toHtaccess(buildManifest(sampleInputs()))).toBe(text);
    expect(checkedRegexes(text)).toBeGreaterThan(50);
    for (const directive of [
      "Options -Indexes -MultiViews", "DirectoryIndex index.html", "DirectorySlash Off",
      "ErrorDocument 404 /404.html", "ErrorDocument 410 /410.html", "RewriteEngine On",
      "Header always set X-Content-Type-Options nosniff", 'Header always set X-Robots-Tag "noindex, nofollow"',
    ]) expect(text).toContain(directive);
    const names = new Set(text.split("\n").filter((line) => line !== "" && !line.startsWith("#"))
      .map((line) => line.split(" ")[0]!));
    expect([...names].sort()).toEqual([
      "AddDefaultCharset", "AddType", "DirectoryIndex", "DirectorySlash", "ErrorDocument", "Header", "Options",
      "RewriteCond", "RewriteEngine", "RewriteRule",
    ]);
  });

  test("a line break in release data cannot add a directive", () => {
    const retired = ["/x%0AHeader%20set%20X-Injected%20yes%0A%23/"];
    expect(() => toHtaccess(buildManifest(sampleInputs({ retired })))).toThrow("Control character");
  });

  test("quotes arguments as Apache reads them", () => {
    expect(directiveArguments(String.raw`RewriteRule "a b\"c\\d" x\y [L]`))
      .toEqual(["RewriteRule", String.raw`a b"c\d`, String.raw`x\y`, "[L]"]);
  });
});

test("direct access to the prerendered variants is blocked in every spelling", () => {
  const { decide, htaccess } = bothSides(buildManifest(sampleInputs()));
  for (const url of [
    "/_p/all/product/index.html", "/_p/all/product/", "/%5Fp/all/product/", "/%5fP/all/product/index.html",
    "//_p/2/blog/index.html", "///_p/3/blog/",
    // Dot segments are removed by the server before rewriting; the resolver does it too.
    "/a/../_p/2/blog/index.html", "/./_p/2/blog/index.html",
  ]) expect(decide(url, LISTING_FILES)).toMatchObject({ file: "404.html", status: 404 });
  // The internal rewrite still works, and the block does not read the request line.
  expect(decide("/blog/?page=2", LISTING_FILES)).toMatchObject({ file: "_p/2/blog/index.html" });
  expect(decide("/product/?q=gas", LISTING_FILES)).toMatchObject({ file: "_p/all/product/index.html" });
  expect(htaccess).not.toContain("THE_REQUEST");
});

test("percent-encoded data paths match decoded requests", () => {
  const encoded = "/%d0%bc%d0%b8%d1%80/";
  const { decide, htaccess } = bothSides(buildManifest(sampleInputs({
    redirects: new Map([[encoded, "/blog/"]]),
    retired: ["/%d0%bf%d1%80%d0%b8%d0%b2%d0%b5%d1%82/"],
    paginated: new Map([["/%d1%81%d0%b0%d0%b9%d1%82/", 4]]),
    searchable: ["/%d0%ba%d0%b0%d1%82%d0%b0%d0%bb%d0%be%d0%b3/"],
  })));
  const files = new Set([
    "привет/index.html", "_p/2/сайт/index.html", "_p/4/сайт/index.html", "_p/all/каталог/index.html",
  ]);
  for (const line of htaccess.split("\n").filter((entry) => entry.startsWith("RewriteRule")))
    expect(line.split(" ")[1]).not.toContain("%");
  for (const url of [encoded, "/мир/"]) expect(decide(url, files)).toMatchObject({ status: 308, location: "/blog/" });
  // The retired rule wins even though a file with that name exists.
  for (const url of ["/%d0%bf%d1%80%d0%b8%d0%b2%d0%b5%d1%82/", "/привет/"])
    expect(decide(url, files)).toMatchObject({ file: "404.html", status: 404 });
  const site = "/%d1%81%d0%b0%d0%b9%d1%82/";
  expect(decide(`${site}?page=2`, files)).toMatchObject({ file: "_p/2/сайт/index.html" });
  expect(decide(`${site}?page=9`, files)).toMatchObject({ file: "_p/4/сайт/index.html" });
  expect(decide("/%d0%ba%d0%b0%d1%82%d0%b0%d0%bb%d0%be%d0%b3/?q=x", files))
    .toMatchObject({ file: "_p/all/каталог/index.html" });
});

test("legacy ids read p first and at most ten digits", () => {
  const { decide } = bothSides(buildManifest(sampleInputs({ ids: new Map([[724, "/produk/a/"], [6972, "/produk/b/"]]) })));
  const to = (url: string) => expect([url, outcomeOf(decide(url, LISTING_FILES))]);
  for (const url of [
    "/?p=724", "/?page_id=724", "/?p=0000000724", "/?x=1&p=724", "/?pp=1&p=724&page_id=6972",
    "/?p=724&page_id=6972", "/?page_id=724&page_id=abc",
  ]) to(url).toEqual([url, { type: "redirect", status: 308, location: "/produk/a/" }]);
  for (const url of ["/?page_id=6972&q=1", "/?page_id=0000006972"])
    to(url).toEqual([url, { type: "redirect", status: 308, location: "/produk/b/" }]);
  // `p` wins even when it is unknown.
  for (const url of ["/?p=9999999999&page_id=6972", "/?p=999&page_id=724", "/?page_id=999"])
    to(url).toEqual([url, { type: "serve", file: "404.html", status: 404 }]);
  for (const url of [
    "/?p=abc&page_id=724", "/?p=&page_id=724", "/?p=abc&p=724", "/?p=00000000724", "/?page_id=12345678901",
    "/?page_id=abc&page_id=724", "/?pp=724", "/?xp=724",
  ]) to(url).toEqual([url, { type: "serve", file: "index.html", status: 200 }]);
  to("/blog/?p=724").toEqual(["/blog/?p=724", { type: "serve", file: "blog/index.html", status: 200 }]);
});

test("a blank search serves the plain page", () => {
  const { decide } = bothSides(buildManifest(sampleInputs()));
  const check = (urls: string[], file: string) => {
    for (const url of urls) expect([url, outcomeOf(decide(url, LISTING_FILES))])
      .toEqual([url, { type: "serve", file, status: 200 }]);
  };
  check([
    "/product/?q=%20", "/product/?q=+", "/product/?q=%20%20+", "/product/?q=", "/product/?q",
    "/product/?q=&q=x", "/product/?%71=x", "/product/?qq=x",
  ], "product/index.html");
  check([
    "/product/?q=a", "/product/?q=%20a", "/product/?q=+a+", "/product/?q=%2B", "/product/?q=%2",
    "/product/?q=%C2%A0", "/product/?x=1&q=gas", "/product/?q=x&q=", "/product/?q=gas&page=2",
  ], "_p/all/product/index.html");
});

test("a page past the end shows the last page", () => {
  const { decide } = bothSides(buildManifest(sampleInputs()));
  const fileOf = (url: string) => [url, outcomeOf(decide(url, LISTING_FILES))];
  const served = (url: string, file: string) => [url, { type: "serve" as const, file, status: 200 }];
  for (const page of ["3", "4", "99999", "00004", "03"])
    expect(fileOf(`/blog/?page=${page}`)).toEqual(served(`/blog/?page=${page}`, "_p/3/blog/index.html"));
  expect(fileOf("/blog/?page=2")).toEqual(served("/blog/?page=2", "_p/2/blog/index.html"));
  for (const query of [
    "page=0", "page=1", "page=01", "page=abc", "page=", "page=100000", "page=000004", "page=-2",
    "page=abc&page=3", "utm=1",
  ]) expect(fileOf(`/blog/?${query}`)).toEqual(served(`/blog/?${query}`, "blog/index.html"));
});

test("merged queries put the target first", () => {
  const { decide } = bothSides(buildManifest(sampleInputs()));
  for (const [url, location] of [
    ["/blog/page/2/", "/blog/?page=2"], ["/blog/page/2/?page=5", "/blog/?page=2"],
    ["/blog/page/2/?x=1", "/blog/?page=2&x=1"], ["/blog/page/2/?x=1&page=5", "/blog/?page=2"],
    ["/blog/page/2/?xpage=5", "/blog/?page=2&xpage=5"], ["/product/page/3/?q=a", "/product/?page=3&q=a"],
    ["/category/news/page/2/?page=9&x=1", "/category/news/?page=2"],
  ]) expect(decide(url!)).toMatchObject({ status: 308, location: location! });
});

// A real build, when one is available locally: both consumers must agree on every recorded probe.
const reference = join(import.meta.dir, "../../.data/main-site/reference-rust");
const build = join(reference, "real");

describe.skipIf(!existsSync(join(build, "routes.json")))("real build", () => {
  test("htaccess matches the reference and agrees with the resolver on every probe", () => {
    const manifest = JSON.parse(readFileSync(join(build, "routes.json"), "utf8")) as RouteManifest;
    const htaccess = toHtaccess(manifest);
    expect(htaccess === readFileSync(join(build, ".htaccess"), "utf8")).toBe(true);
    expect(checkedRegexes(htaccess)).toBeGreaterThan(400);
    const files = new Set(readdirSync(build, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => relative(build, join(entry.parentPath, entry.name))));
    const probes = JSON.parse(readFileSync(join(reference, "responses-real.json"), "utf8")) as
      { method: string; target: string }[];
    const differing: string[] = [];
    let checked = 0;
    for (const { method, target } of probes) {
      const { path, query } = splitUrl(target.split("#")[0]!);
      // The simulator does not model what Apache does itself: merging slashes, removing dot
      // segments, refusing bad escapes and escaping captured text. Compare plain paths only.
      if (method !== "GET" || !/^(\/[A-Za-z0-9._~-]+)*\/?$/.test(path) || /\/\.\.?(\/|$)/.test(path)) continue;
      const expected = outcomeOf(resolve(manifest, { host: APEX, path, query }, (file) => files.has(file)));
      const actual = run(htaccess, APEX, path, query, files);
      if (JSON.stringify(actual) !== JSON.stringify(expected)) differing.push(target);
      checked++;
    }
    expect(differing).toEqual([]);
    expect(checked).toBeGreaterThan(5000);
  }, 60_000);
});
