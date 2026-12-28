import {
  distinctHrefs,
  expect,
  hasHorizontalOverflow,
  productLinks,
  test,
} from "./fixture";

const PRICE = /Rp\s*150\.000/;
const COMMERCE_CONTROL =
  /keranjang|cart|checkout|quantity|jumlah|tambah ke|add to/i;

test.describe("home and navigation", () => {
  test("home renders with navigation and no horizontal overflow", async ({
    page,
  }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page.locator("main")).toBeVisible();
    await expect(
      page.locator('header a[href="/product/"]').first(),
    ).toBeAttached();
    await expect(
      page.locator('header a[href="/blog/"]').first(),
    ).toBeAttached();
    expect(await hasHorizontalOverflow(page)).toBe(false);
  });

  test("desktop navigation is visible", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "desktop only");
    await page.goto("/");
    const nav = page.getByRole("navigation", {
      name: /menu utama|main navigation/i,
    });
    await expect(nav.locator('a[href="/product/"]')).toBeVisible();
  });

  test("mobile menu opens and navigates", async ({ page }, info) => {
    test.skip(info.project.name !== "mobile", "mobile only");
    await page.goto("/");
    await page.locator("summary", { hasText: /menu/i }).click();
    const nav = page.getByRole("navigation", {
      name: /menu ponsel|mobile navigation/i,
    });
    await expect(nav).toBeVisible();
    await nav.locator('a[href="/blog/"]').click();
    await expect(page).toHaveURL(/\/blog\/$/);
  });

  test("blog listing marks exactly one active link in the desktop nav", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "desktop only");
    await page.goto("/blog/");
    const nav = page.getByRole("navigation", {
      name: /menu utama|main navigation/i,
    });
    const current = nav.locator('a[aria-current="page"]');
    await expect(current).toHaveCount(1);
    await expect(current).toHaveAttribute("href", "/blog/");
  });

  test("404 and product detail pages mark no active link", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "desktop only");
    const nav = page.getByRole("navigation", {
      name: /menu utama|main navigation/i,
    });
    await page.goto("/halaman-yang-tidak-ada/");
    await expect(nav.locator('a[aria-current="page"]')).toHaveCount(0);
    await page.goto("/product/");
    const [first] = await distinctHrefs(productLinks(page));
    await page.goto(first);
    await expect(nav.locator('a[aria-current="page"]')).toHaveCount(0);
  });

  test("Escape closes the mobile menu and returns focus to the summary", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "mobile", "mobile only");
    await page.goto("/");
    const details = page.locator("details.main-mobile-nav");
    const summary = details.locator("summary");
    await summary.click();
    await expect(details).toHaveJSProperty("open", true);
    await page.keyboard.press("Escape");
    await expect(details).toHaveJSProperty("open", false);
    await expect(summary).toBeFocused();
  });

  test("the mobile menu is closed after following a link in it", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "mobile", "mobile only");
    await page.goto("/");
    const details = page.locator("details.main-mobile-nav");
    await details.locator("summary").click();
    await details.locator('nav a[href="/blog/"]').click();
    await expect(page).toHaveURL(/\/blog\/$/);
    await expect(details).toHaveJSProperty("open", false);
  });

  test("/blog redirects to /blog/", async ({ page }) => {
    await page.goto("/blog");
    await expect(page).toHaveURL(/\/blog\/$/);
  });

  test("/tag/anything/ lands on /blog/", async ({ page }) => {
    await page.goto("/tag/anything/");
    await expect(page).toHaveURL(/\/blog\/$/);
  });

  test("unknown URL answers 404 with the custom not-found page", async ({
    page,
  }) => {
    const response = await page.goto("/halaman-yang-tidak-ada/");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(
      page.locator('main a[href="/"], a[href="/"]').first(),
    ).toBeAttached();
  });
});

test.describe("catalog", () => {
  test("shows 12 products on page 1 and the rest on page 2", async ({
    page,
  }) => {
    await page.goto("/product/");
    expect(await distinctHrefs(productLinks(page))).toHaveLength(12);
    await page.locator('nav[aria-label="Pagination"] a[rel="next"]').click();
    await expect(page).toHaveURL(/page=2/);
    expect(await distinctHrefs(productLinks(page))).toHaveLength(2);
    expect(await hasHorizontalOverflow(page)).toBe(false);
  });

  test("the first catalog card image is not lazy-loaded", async ({ page }) => {
    await page.goto("/product/");
    const image = page.locator("main .main-card img").first();
    test.skip(
      (await image.count()) === 0,
      "fixture gives the first card no image",
    );
    await expect(image).not.toHaveAttribute("loading", "lazy");
  });

  test("search without results shows the empty state", async ({ page }) => {
    await page.goto("/product/");
    const search = page.getByRole("search");
    await search.getByRole("textbox").fill("zzzzqqqq tidak ada");
    await search.getByRole("textbox").press("Enter");
    await expect(page).toHaveURL(/q=/);
    await expect(page.getByRole("status")).toBeVisible();
    expect(await distinctHrefs(productLinks(page))).toHaveLength(0);
  });

  test("product category lists its products, nested category renders", async ({
    page,
  }) => {
    const response = await page.goto("/product-category/regulator/");
    expect(response?.status()).toBe(200);
    expect(
      (await distinctHrefs(productLinks(page))).length,
    ).toBeGreaterThanOrEqual(1);
    const nested = await page.goto("/product-category/aksesoris/selang/");
    expect(nested?.status()).toBe(200);
    expect(
      (await distinctHrefs(productLinks(page))).length,
    ).toBeGreaterThanOrEqual(1);
  });
});

test.describe("product detail", () => {
  test("external product links to the marketplace and shows no price", async ({
    page,
  }) => {
    await page.goto("/produk/produk-contoh-1/");
    const hosts = await page
      .locator("main a[href^='https://']")
      .evaluateAll((nodes) =>
        nodes.map((node) => new URL((node as HTMLAnchorElement).href).hostname),
      );
    expect(hosts).toContain("shopee.co.id");
    await expect(page.locator("main")).not.toContainText(/Rp\s*\d/);
  });

  test("purchasable simple product shows the price and a contact action, no cart", async ({
    page,
  }) => {
    await page.goto("/produk/produk-contoh-2/");
    await expect(page.locator("main")).toContainText(PRICE);
    await expect(
      page
        .locator('main a[href="/kontak/"], main a[href^="https://wa.me/"]')
        .first(),
    ).toBeVisible();
    await expect(page.locator('input[type="number"], form')).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: COMMERCE_CONTROL }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: COMMERCE_CONTROL }),
    ).toHaveCount(0);
  });

  test("non-purchasable simple product has no price and no commerce controls", async ({
    page,
  }) => {
    await page.goto("/produk/produk-contoh-3/");
    await expect(page.locator("main")).not.toContainText(/Rp\s*\d/);
    await expect(
      page.getByRole("button", { name: COMMERCE_CONTROL }),
    ).toHaveCount(0);
    await expect(page.locator('main a[href="/kontak/"]').first()).toBeVisible();
  });
});

test.describe("blog and guides", () => {
  test("blog list links to posts", async ({ page }) => {
    await page.goto("/blog/");
    const posts = await distinctHrefs(
      page.locator('main a[href^="/artikel-contoh-"]'),
    );
    expect(posts.length).toBeGreaterThanOrEqual(1);
  });

  test("blog cards render the date as a time element", async ({ page }) => {
    await page.goto("/blog/");
    await expect(
      page.locator("main .main-card time[datetime]").first(),
    ).toBeAttached();
  });

  test("post detail shows a date", async ({ page }) => {
    await page.goto("/artikel-contoh-5/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Artikel Contoh 5",
    );
    await expect(page.locator("main")).toContainText(/2026/);
  });

  test("post category lists only its own posts", async ({ page }) => {
    await page.goto("/category/kabar-contoh/");
    await expect(
      page.locator('main a[href="/artikel-contoh-2/"]').first(),
    ).toBeAttached();
    await expect(page.locator('main a[href="/artikel-contoh-1/"]')).toHaveCount(
      0,
    );
  });

  test("guides list shows the guide and not the blog list", async ({
    page,
  }) => {
    await page.goto("/panduan-instalasi/");
    await expect(
      page.locator('main a[href="/panduan/panduan-contoh/"]').first(),
    ).toBeAttached();
    await expect(page.locator('main a[href^="/artikel-contoh-"]')).toHaveCount(
      0,
    );
  });
});

test.describe("contact", () => {
  test("/kontak/ shows contact channels and no form while leads are disabled", async ({
    page,
  }) => {
    await page.goto("/kontak/");
    await expect(page.locator("form:not([role='search'])")).toHaveCount(0);
    await expect(
      page
        .locator(
          'main a[href*="support.gascompsuperlock.com"], main a[href^="https://wa.me/"]',
        )
        .first(),
    ).toBeAttached();
  });
});

const PAGES = [
  "/",
  "/about-us/",
  "/kontak/",
  "/join-reseller/",
  "/privacy-policy-2/",
  "/product/",
  "/product/?page=2",
  "/blog/",
  "/panduan-instalasi/",
  "/produk/produk-contoh-1/",
  "/produk/produk-contoh-2/",
  "/artikel-contoh-1/",
  "/panduan/panduan-contoh/",
  "/category/kabar-contoh/",
  "/product-category/regulator/",
];

test.describe("page invariants", () => {
  for (const path of PAGES) {
    test(`one h1, lang id, self canonical, no overflow: ${path}`, async ({
      page,
    }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(page.locator("html")).toHaveAttribute("lang", "id");
      const canonical = await page
        .locator('link[rel="canonical"]')
        .getAttribute("href");
      expect(canonical, "canonical present").toBeTruthy();
      const canonicalPath = new URL(canonical ?? "", page.url()).pathname;
      expect(canonicalPath).toBe(new URL(path, page.url()).pathname);
      expect(canonicalPath.endsWith("/")).toBe(true);
      expect(await hasHorizontalOverflow(page)).toBe(false);
    });
  }
});

const HELP_ORIGIN = "https://support.gascompsuperlock.com";
const LANDING_PAGES = [
  "/",
  "/about-us/",
  "/join-reseller/",
  "/kontak/",
  "/product/",
];

/** Hooks in page order. The fixture carries the featured product and the Superlock category. */
const LANDING_HOOKS: Record<string, { hooks: string[] }> = {
  "/": {
    hooks: [
      "hero",
      "categories",
      "featured",
      "about",
      "products",
      "difference",
      "help",
    ],
  },
  "/about-us/": {
    hooks: ["hero", "products", "service", "difference", "help"],
  },
  "/join-reseller/": { hooks: ["hero", "benefits", "perks", "channels"] },
  "/kontak/": { hooks: ["hero", "contact-cards", "channels"] },
  "/product/": { hooks: ["hero", "categories", "reseller-cta"] },
};

const LANDING_H1: Record<string, string> = {
  "/": "Pilihan Tepat untuk Peralatan Gas Bersertifikat",
  "/about-us/": "Membawa Revolusi dalam Regulator Gas untuk Anda",
  "/join-reseller/": "Dibantu Sampai Laku",
  "/kontak/": "Ayo Terhubung dengan Kami",
  "/product/": "Temukan Regulator & Aksesoris Gas Terbaik dari Gascomp",
};

async function landingHooks(page: import("@playwright/test").Page) {
  return page
    .locator("main [data-landing]")
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-landing") ?? ""),
    );
}

test.describe("landing sections", () => {
  for (const path of LANDING_PAGES) {
    test(`sections appear in order and the h1 matches: ${path}`, async ({
      page,
    }) => {
      await page.goto(path);
      expect(await landingHooks(page)).toEqual(LANDING_HOOKS[path].hooks);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        LANDING_H1[path],
      );
      await expect(page.locator('main [data-landing="hero"] h1')).toHaveCount(
        1,
      );
    });

    test(`images are local and decode after scrolling into view: ${path}`, async ({
      page,
    }) => {
      await page.goto(path);
      const images = page.locator("main img");
      const count = await images.count();
      for (let index = 0; index < count; index += 1) {
        const image = images.nth(index);
        // Release media, or a picture shipped with the site (the home hero banner).
        expect(await image.getAttribute("src")).toMatch(
          /^\/(main-media|assets\/img)\//,
        );
        await image.scrollIntoViewIfNeeded();
        await expect
          .poll(() =>
            image.evaluate((node) => (node as HTMLImageElement).naturalWidth),
          )
          .toBeGreaterThan(0);
      }
    });

    test(`copy has no placeholder or promotional leftovers: ${path}`, async ({
      page,
    }) => {
      const response = await page.goto(path);
      const html = (await response?.text()) ?? "";
      for (const banned of [
        "Lorem",
        "Promo Berakhir",
        "Trusted by Customers",
        "Best Seller",
      ])
        expect(html, banned).not.toContain(banned);
    });
  }

  test("loading all five pages makes no request to another origin", async ({
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? "http://127.0.0.1:3200").origin;
    const foreign: string[] = [];
    page.on("request", (request) => {
      const url = request.url();
      if (
        !url.startsWith("data:") &&
        !url.startsWith("blob:") &&
        new URL(url).origin !== origin
      )
        foreign.push(url);
    });
    for (const path of LANDING_PAGES) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
    }
    expect(foreign).toEqual([]);
  });

  test("catalog page 2 and a search show no hero, and the empty search state stays", async ({
    page,
  }) => {
    await page.goto("/product/?page=2");
    await expect(page.locator('[data-landing="hero"]')).toHaveCount(0);
    await expect(page.locator('[data-landing="categories"]')).toHaveCount(0);
    await page.goto("/product/?q=zzz");
    await expect(page.locator('[data-landing="hero"]')).toHaveCount(0);
    await expect(page.getByRole("status")).toBeVisible();
    expect(await distinctHrefs(productLinks(page))).toHaveLength(0);
  });

  test("/kontak/ offers email and WhatsApp and has no form", async ({
    page,
  }) => {
    await page.goto("/kontak/");
    await expect(
      page.locator('main a[href^="mailto:"]').first(),
    ).toBeAttached();
    await expect(
      page.locator('main a[href="https://wa.me/6285283841315"]').first(),
    ).toBeAttached();
    await expect(page.locator("form:not([role='search'])")).toHaveCount(0);
  });

  test("/join-reseller/ has no form while leads are disabled", async ({
    page,
  }) => {
    await page.goto("/join-reseller/");
    await expect(page.locator("form:not([role='search'])")).toHaveCount(0);
  });

  test("the footer shows four link groups and does not overflow", async ({
    page,
  }) => {
    await page.goto("/");
    const footer = page.locator("footer.main-footer");
    await expect(footer).toBeAttached();
    for (const name of [/^(situs|site)$/i, /^(bantuan|help)$/i, /^legal$/i])
      await expect(footer.getByRole("navigation", { name })).toBeAttached();
    await expect(footer.locator("nav")).toHaveCount(3);
    await expect(footer.locator('a[href="/product/"]')).toBeAttached();
    await expect(
      footer.locator(`a[href="${HELP_ORIGIN}/service-center"]`),
    ).toBeAttached();
    await expect(footer.locator('a[href="/privacy-policy-2/"]')).toBeAttached();
    await expect(footer.locator('a[href^="mailto:"]')).toBeAttached();
    await footer.scrollIntoViewIfNeeded();
    expect(await hasHorizontalOverflow(page)).toBe(false);
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("home and catalog show their content", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1").first()).toBeVisible();
    await page.goto("/product/");
    await expect(page.locator("h1").first()).toBeVisible();
    await expect(page.locator("a.main-card")).toHaveCount(12);
  });

  test("a search query leaves every item visible", async ({ page }) => {
    await page.goto("/product/?q=zzz");
    const items = page.locator("[data-search-item]");
    expect(await items.count()).toBeGreaterThan(0);
    for (const item of await items.all()) await expect(item).toBeVisible();
  });

  test("the mobile menu opens with a click on its summary", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "mobile", "390 px viewport only");
    await page.goto("/");
    const details = page.locator("details.main-mobile-nav");
    await details.locator("summary").click();
    await expect(details).toHaveJSProperty("open", true);
    await expect(details.locator("nav")).toBeVisible();
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  for (const path of ["/", "/product/"]) {
    test(`${path} reveals nothing with opacity or animation`, async ({
      page,
    }) => {
      await page.goto(path);
      const state = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".fx-rise")].map((el) => ({
          opacity: Number(getComputedStyle(el).opacity),
          animations: el.getAnimations().length,
        })),
      );
      expect(state.length).toBeGreaterThan(0);
      for (const item of state) {
        expect(item.opacity).toBe(1);
        expect(item.animations).toBe(0);
      }
    });
  }
});

test.describe("keyboard focus", () => {
  /** Tab until `selector` matches the focused element; fails after `limit` presses. */
  async function tabTo(
    page: import("@playwright/test").Page,
    selector: string,
    limit = 80,
  ) {
    for (let i = 0; i < limit; i++) {
      await page.keyboard.press("Tab");
      if (
        await page.evaluate(
          (s) => document.activeElement?.matches(s) ?? false,
          selector,
        )
      )
        return;
    }
    throw new Error(`Tab never reached ${selector}`);
  }

  async function ring(page: import("@playwright/test").Page) {
    return page.evaluate(() => {
      const style = getComputedStyle(document.activeElement as Element);
      return {
        style: style.outlineStyle,
        width: parseFloat(style.outlineWidth),
      };
    });
  }

  test("focus rings are visible and the sticky header never covers the target", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "desktop navigation only");
    await page.goto("/product/");
    const header = await page.locator("header").first().boundingBox();
    const headerHeight = header ? header.y + header.height : 0;
    for (const selector of [
      "header nav a",
      "a.main-card",
      "main a.main-button",
    ]) {
      await tabTo(page, selector);
      const outline = await ring(page);
      expect(outline.style, `${selector} outline-style`).not.toBe("none");
      expect(outline.width, `${selector} outline-width`).toBeGreaterThanOrEqual(
        2,
      );
      // Header links live in the header itself; only content must stay clear of it.
      if (selector.startsWith("header")) continue;
      await page.evaluate(() =>
        (document.activeElement as HTMLElement).scrollIntoView(),
      );
      const top = await page.evaluate(
        () =>
          (document.activeElement as HTMLElement).getBoundingClientRect().top,
      );
      expect(
        top,
        `${selector} top edge below the header`,
      ).toBeGreaterThanOrEqual(headerHeight - 1);
    }
  });
});
