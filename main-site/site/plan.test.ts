import { describe, expect, test } from "bun:test";
import { defaultConfig } from "../core/release";
import { validateManifest } from "../routes/manifest";
import { parse } from "./cli";
import { escapeXml, robots, sitemap } from "./discovery";
import { sampleIndex } from "./fixture";
import { HIDDEN_FILES, routeInputs, siteManifest } from "./inputs";
import { pageFile, planPages, type Variant } from "./pages";

const index = sampleIndex();
const plans = planPages(index);
const has = (path: string, variant: Variant) => plans.some((plan) => plan.path === path && plan.variant === variant);

describe("pages", () => {
  test("listings get numbered and search variants, redirects get no page", () => {
    expect([has("/blog/", "plain"), has("/blog/", 2), has("/blog/", 3), has("/blog/", "all")]).toEqual([true, true, false, true]);
    expect(has("/old/", "plain")).toBe(false);
    expect(has("/product/", "all")).toBe(false);
  });

  test("output files", () => {
    expect(pageFile("/", "plain")).toBe("index.html");
    expect(pageFile("/blog/", 3)).toBe("_p/3/blog/index.html");
    expect(pageFile("/a/b/", "all")).toBe("_p/all/a/b/index.html");
    expect(pageFile("/%D0%BC/", "plain")).toBe("\u043c/index.html");
    for (const path of ["/a%2Fb/", "/a%5Cb/", "/a%00/", "/%2E%2E/", "/%zz/"]) expect(() => pageFile(path, "plain")).toThrow(path);
  });
});

describe("route inputs", () => {
  test("follow the plan", () => {
    const inputs = routeInputs(index, { ...defaultConfig(), origin: "https://example.test:8443" }, plans);
    expect(inputs.apexHost).toBe("example.test");
    for (const path of ["/", "/about-us/", "/category/news/", "/product/"]) expect(inputs.pages).toContain(path);
    expect(inputs.pages).not.toContain("/old/");
    expect([...inputs.paginated]).toEqual([["/blog/", 2], ["/category/news/", 2]]);
    expect(inputs.searchable).toEqual(["/blog/", "/category/news/"]);
    expect(inputs.ids.get(1)).toBe("/about-us/");
    expect([...inputs.redirects]).toEqual([["/old/", "/about-us/"]]);
    expect([inputs.retired, inputs.indexable]).toEqual([["/gone/"], false]);
  });

  test("the manifest is valid and hides build files before the slash rules", () => {
    const { rules, ...manifest } = siteManifest(routeInputs(index, defaultConfig(), plans));
    expect(validateManifest({ ...manifest, rules })).toEqual([]);
    const at = rules.findIndex(({ pattern }) => pattern === HIDDEN_FILES);
    expect(rules[at]?.action).toBe("NotFound");
    expect(rules[at + 1]?.section).toBe("TrailingSlash");
  });
});

describe("discovery", () => {
  test("robots.txt is closed unless indexable", () => {
    expect(robots(defaultConfig())).toBe("User-agent: *\nDisallow: /\n");
    expect(robots({ ...defaultConfig(), indexable: true })).toEndWith("Sitemap: https://gascompsuperlock.com/sitemap.xml\n");
  });

  test("the sitemap skips retired and redirected paths and dates categories by their newest record", () => {
    const text = sitemap(index, defaultConfig());
    expect(text).toContain("<loc>https://gascompsuperlock.com/about-us/</loc><lastmod>2026-02-01T00:00:00.000Z</lastmod>");
    expect(text).toContain("<loc>https://gascompsuperlock.com/category/news/</loc><lastmod>2026-01-13T00:00:00.000Z</lastmod>");
    expect(text).not.toMatch(/\/(old|gone)\//);
    expect(escapeXml(`a&b<c>'"`)).toBe("a&amp;b&lt;c&gt;&apos;&quot;");
  });
});

describe("command line", () => {
  test("build and serve options", () => {
    expect(parse(["build", "--data", "d", "--out=o", "--repo", "r"])).toEqual({ type: "build", data: "d", out: "o", repo: "r" });
    expect(parse(["serve", "--dir", "out"])).toEqual({ type: "serve", dir: "out", host: "127.0.0.1", port: 3250 });
    expect(parse(["build", "--help"])).toEqual({ type: "help" });
    for (const args of [["build"], ["build", "--out", "o", "--bogus", "1"], ["serve", "--dir", "o", "--port", "x"], ["serve", "--out", "x"], ["other"], []])
      expect(() => parse(args)).toThrow();
  });
});
