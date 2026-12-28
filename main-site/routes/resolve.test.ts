import { describe, expect, test } from "bun:test";
import { buildManifest } from "./build";
import { validateManifest } from "./manifest";
import { resolve } from "./resolve";
import { APEX, bothSides, LISTING_FILES, sampleInputs, SUPPORT } from "./test-sample";

const { manifest, decide } = bothSides(buildManifest(sampleInputs()));

function redirectFor(url: string, host?: string): [number, string] | null {
  const decision = decide(url, new Set(), host);
  return decision.type === "redirect" ? [decision.status, decision.location] : null;
}
const statusOf = (url: string): number => decide(url).status;
function header(url: string, name: string, files?: ReadonlySet<string>): string | undefined {
  return decide(url, files).headers.find((entry) => entry.name === name)?.value;
}

test("redirect table", () => {
  const rows: [string, number, string][] = [
    ["/produk/", 308, "/product/"], ["/shop/", 308, "/product/"], ["/tentang-kami/", 308, "/about-us/"],
    ["/hubungi-kami/", 308, "/kontak/"], ["/join-gascomp/", 308, "/join-reseller/"], ["/home/", 308, "/"],
    ["/dll/", 308, `${SUPPORT}/klaim-garansi`], ["/klaim-garansi/", 308, `${SUPPORT}/klaim-garansi`],
    ["/lapor-kendala/", 308, `${SUPPORT}/lapor-kendala`], ["/service-center/", 308, `${SUPPORT}/service-center`],
    ["/gascomp-care/", 308, `${SUPPORT}/gascomp-care`], ["/gascomp-care/login/", 308, `${SUPPORT}/gascomp-care/login`],
    ["/klaim-garansi/a/b/", 308, `${SUPPORT}/klaim-garansi/a/b`], ["/tag/x/", 308, "/blog/"],
    ["/tag/x/y/", 308, "/blog/"], ["/author/jane/", 308, "/blog/"], ["/feed/", 308, "/blog/"],
    ["/comments/feed/", 308, "/blog/"], ["/2024/", 308, "/blog/"], ["/2024/05/", 308, "/blog/"],
    ["/2024/05/17/my-post/", 308, "/my-post/"], ["/some-post/feed/", 308, "/some-post/"],
    ["/blog/feed/", 308, "/blog/"], ["/blog/page/3/", 308, "/blog/?page=3"],
    ["/category/news/page/2/", 308, "/category/news/?page=2"],
    ["/product-category/a/b/page/4/", 308, "/product-category/a/b/?page=4"],
    ["/shop/page/5/", 308, "/product/?page=5"], ["/product/page/6/", 308, "/product/?page=6"],
    ["/product/widget/", 308, "/produk/widget/"], ["/product-tag/x/", 308, "/product/"],
    ["/brand/acme/", 308, "/product/"], ["/panduan/", 308, "/panduan-instalasi/"],
    ["/kategori/a/", 308, "/panduan-instalasi/"], ["/promo/", 307, "/product/"], ["/cart/", 307, "/product/"],
    ["/checkout/", 307, "/product/"], ["/my-account/", 307, "/product/"], ["/my-account/orders/", 307, "/product/"],
    ["/sitemap_index.xml", 308, "/sitemap.xml"], ["/post-sitemap.xml", 308, "/sitemap.xml"],
    ["/product-sitemap12.xml", 308, "/sitemap.xml"], ["/wp-sitemap.xml", 308, "/sitemap.xml"],
    // Trailing slash normalization.
    ["/blog", 308, "/blog/"], ["/klaim-garansi", 308, "/klaim-garansi/"], ["/sitemap.xml/", 308, "/sitemap.xml"],
    // Release redirects and legacy ids.
    ["/panduan/old/", 308, "/panduan-instalasi/"], ["/?p=7", 308, "/produk/widget/"],
    ["/?page_id=7", 308, "/produk/widget/"],
  ];
  for (const [url, status, location] of rows) expect([url, redirectFor(url)]).toEqual([url, [status, location]]);
});

test("the query is kept or merged", () => {
  expect(redirectFor("/blog?utm=1")).toEqual([308, "/blog/?utm=1"]);
  expect(redirectFor("/blog/page/3/?utm=1")).toEqual([308, "/blog/?page=3&utm=1"]);
  expect(redirectFor("/shop/?utm=1")).toEqual([308, "/product/?utm=1"]);
});

test("canonical paths do not redirect", () => {
  for (const path of [
    "/", "/blog/", "/product/", "/produk/widget/", "/panduan/install-guide/", "/panduan-instalasi/", "/some-post/",
    "/about-us/", "/kontak/", "/join-reseller/", "/category/news/", "/product-category/a/b/", "/privacy-policy-2/",
    "/sitemap.xml", "/robots.txt", "/main-media/abc.webp", "/favicon.ico", "/icon.svg", "/.well-known/security.txt",
  ]) expect([path, redirectFor(path)]).toEqual([path, null]);
});

test("legacy uploads redirect with 307", () => {
  expect(redirectFor("/wp-content/uploads/2024/01/a.png")).toEqual([307, "/main-media/abc.webp"]);
  expect(statusOf("/wp-content/uploads/2024/01/missing.png")).toBe(404);
});

test("host redirects keep path and query", () => {
  const www = `www.${APEX}`;
  for (const url of ["/", "/blog/", "/blog", "/a/b.webp", "/blog/?page=2"])
    expect(redirectFor(url, www)).toEqual([308, `https://${APEX}${url}`]);
  expect(redirectFor("/", "WWW.gascompsuperlock.com:443")).toEqual([308, `https://${APEX}/`]);
  expect(redirectFor("/klaim-garansi", `bantuan.${APEX}`)).toEqual([308, `${SUPPORT}/klaim-garansi`]);
  expect(redirectFor("/wp-login.php")).toBeNull();
});

test("gone sources answer 410 with and without a slash", () => {
  const paths = [
    "/wp-admin/", "/wp-admin/admin-ajax.php", "/wp-login.php", "/index.php", "/a/b/c.php", "/wp-json/wp/v2/posts/",
    "/wp-includes/js/x.js", "/xmlrpc.php", "/wp-content/plugins", "/wp-content/plugins/synthetic/assets/example.js",
    "/wp-content/themes/x/y.css", "/wp-content/mu-plugins/a", "/wp-content/upgrade/a", "/wp-content/cache/a/b",
    "/wp-content/debug.log", "/wp-content/synthetic.txt", "/backup.7z", "/site.rar", "/dump.tar.bz2",
    "/nested/old.bz2", "/admin/synthetic.sql", "/api/synthetic.php5", "/produk/synthetic.zip", "/.env", "/.env.local",
    "/.env.production.local", "/.git", "/.git/config", "/.git/objects/ab/synthetic", "/.htaccess", "/.htaccess.bk",
    "/.htaccess.backup.copy", "/.htpasswd", "/.DS_Store", "/nested/.env", "/nested/.git/config", "/nested/.DS_Store",
    // Case does not matter for these.
    "/WP-LOGIN.PHP", "/Wp-Admin/", "/Synthetic.ZIP", "/.ENV",
  ];
  for (const path of paths) {
    for (const url of [path, `${path.replace(/\/+$/, "")}/`]) expect([url, statusOf(url)]).toEqual([url, 410]);
  }
  const extensions = [
    "php", "php1", "php2", "php3", "php4", "php5", "php6", "php7", "pht", "phtm", "phtml", "phps", "phar", "sql",
    "sql.gz", "zip", "tar", "tar.gz", "tgz", "gz", "bak", "old", "log", "swp", "7z", "rar", "tar.bz2", "bz2",
  ];
  for (const extension of extensions) {
    for (const prefix of ["", "nested/deep/", "wp-content/uploads/2024/01/"]) {
      const base = `/${prefix}synthetic.${extension}`;
      for (const url of [base, `${base}/`]) expect([url, statusOf(url)]).toEqual([url, 410]);
    }
  }
  for (const extension of ["php", "phtml", "phar"]) expect(statusOf(`/synthetic.${extension}/extra/path`)).toBe(410);
});

test("gone rules leave public routes and extension boundaries alone", () => {
  const paths = [
    "/wp-content/uploads/2024/01/a.png", "/wp-content/uploads/a.webp", `/main-media/${"a1".repeat(32)}.webp`,
    "/.well-known/security.txt", "/.well-known/debug.log", "/.well-known/acme/backup.zip", "/sitemap.xml",
    "/robots.txt", "/favicon.ico", "/icon.svg", "/blog/", "/produk/some-product/", "/produk/6720/",
    "/cara-memasang-gas-elpiji/", "/product-category/a/b/", "/synthetic.php8", "/synthetic.php55",
    "/synthetic.sql.png", "/synthetic.zip.webp", "/.environment", "/.gitignore", "/.htaccess-example",
    "/wp-content/plugins-example/a.js",
  ];
  for (const path of paths) {
    for (const url of [path, `${path.replace(/\/+$/, "")}/`]) expect([url, statusOf(url) === 410]).toEqual([url, false]);
  }
});

test("support-only areas and prerendered variants answer 404", () => {
  for (const url of [
    "/admin/", "/admin/login/", "/admin/main-site/leads/", "/api/", "/api/ai-assistance/status/",
    "/api/main-site/leads/", "/warranty/claims/", "/care-direct/reports/", "/admin", "/api",
    "/_p/2/blog/index.html", "/_p/all/product/index.html", "/_p/", "/_p",
  ]) expect([url, statusOf(url)]).toEqual([url, 404]);
});

test("probes for private files and scripts are refused", () => {
  const files = new Set(["index.html"]);
  for (const path of [
    "/probe-backup.sql", "/probe-archive-a1b2c3.zip", "/load.php", "/create_autologin_a1b2c3d4.php",
    "/.htaccess.bk", "/wp-content/plugins/example-plugin.1.0.0.zip", "/wp-config.php", "/xmlrpc.php",
    "/wp-login.php", "/wp-admin/", "/wp-json/wp/v2/users", "/wp-content/debug.log",
    "/wp-content/uploads/", "/wp-content/uploads/shell.php", "/wp-content/uploads/x.phtml",
    "/wp-content/uploads/x.php5", "/.env", "/.git/config", "/.htaccess", "/admin/", "/api/", "/warranty/claims/",
    "/care-direct/reports/",
  ]) expect([404, 410]).toContain(decide(path, files).status);
  expect(decide("/", files).status).toBe(200);
});

test("security headers are on every answer", () => {
  for (const url of ["/", "/blog", "/wp-login.php", "/admin/", "/nope/", "/?p=7"]) {
    expect(header(url, "X-Content-Type-Options")).toBe("nosniff");
    expect(header(url, "X-Frame-Options")).toBe("DENY");
    expect(header(url, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header(url, "Content-Security-Policy"))
      .toBe("object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
    expect(header(url, "X-Robots-Tag")).toBe("noindex, nofollow");
  }
});

test("an indexable site has no robots header", () => {
  const { htaccess, decide: open } = bothSides(buildManifest(sampleInputs({ indexable: true })));
  expect(open("/").headers.map((entry) => entry.name)).not.toContain("X-Robots-Tag");
  expect(htaccess).not.toContain("X-Robots-Tag");
});

test("cache headers only on existing media and assets", () => {
  const files = new Set(["main-media/a.webp", "assets/site.js", "index.html"]);
  expect(header("/main-media/a.webp", "Cache-Control", files)).toBe("public, max-age=31536000, immutable");
  expect(header("/main-media/a.webp", "Content-Type", files)).toBe("image/webp");
  expect(header("/assets/site.js", "Cache-Control", files)).toBe("public, max-age=3600");
  expect(header("/main-media/missing.webp", "Cache-Control", files)).toBeUndefined();
  expect(header("/", "Cache-Control", files)).toBeUndefined();
});

test("listing query rules", () => {
  const fileOf = (url: string) => {
    const decision = decide(url, LISTING_FILES);
    return decision.type === "serve" ? [decision.file, decision.status] : decision.location;
  };
  const rows: [string, string][] = [
    ["/blog/?page=2", "_p/2/blog/index.html"], ["/blog/?page=03", "_p/3/blog/index.html"],
    ["/blog/?page=4", "_p/3/blog/index.html"], ["/blog/?page=1", "blog/index.html"],
    ["/blog/?page=abc", "blog/index.html"], ["/blog/?page=2&utm=x", "_p/2/blog/index.html"],
    ["/product/?q=gas", "_p/all/product/index.html"], ["/product/?q=", "product/index.html"],
    // A listing without a search box ignores ?q=, a page without pagination ignores ?page=.
    ["/blog/?q=gas", "blog/index.html"], ["/product/?page=2", "product/index.html"], ["/?page=2", "index.html"],
  ];
  for (const [url, file] of rows) expect([url, fileOf(url)]).toEqual([url, [file, 200]]);
});

test("legacy ids count only on the home page and only digits", () => {
  expect(statusOf("/?p=999")).toBe(404);
  expect(statusOf("/?page_id=999")).toBe(404);
  expect(redirectFor("/blog/?p=7")).toBeNull();
  expect(redirectFor("/?p=abc")).toBeNull();
  expect(redirectFor("/?p=007")).toEqual([308, "/produk/widget/"]);
  expect(redirectFor("/?p=7&utm=1")).toEqual([308, "/produk/widget/"]);
});

test("a retired path answers 404 unless its page exists", () => {
  expect(statusOf("/spam-page/")).toBe(404);
  const { decide: kept } = bothSides(buildManifest(sampleInputs({ pages: ["/spam-page/"] })));
  expect(kept("/spam-page/", new Set(["spam-page/index.html"])).status).toBe(200);
});

describe("manifest data", () => {
  test("survives JSON and validates", () => {
    expect(JSON.parse(JSON.stringify(manifest))).toEqual(manifest);
    expect(validateManifest(manifest)).toEqual([]);
  });

  test("an invalid rule pattern never matches", () => {
    const broken = structuredClone(manifest);
    broken.rules = [{ ...broken.rules[0]!, host: null, pattern: "^/($" }];
    expect(validateManifest(broken)).toHaveLength(1);
    expect(resolve(broken, { host: APEX, path: "/", query: "" }, () => true)).toMatchObject({ file: "index.html" });
  });
});
