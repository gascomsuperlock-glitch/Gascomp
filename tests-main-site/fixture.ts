import { expect, test as base } from "@playwright/test";

/**
 * Shared test object: blocks and records every request that leaves the base
 * origin and every uncaught page error, and fails the test on either.
 */
export const test = base.extend({
  page: async ({ page, baseURL }, provide) => {
    const origin = new URL(baseURL ?? "http://127.0.0.1:3200").origin;
    const external: string[] = [];
    const errors: string[] = [];
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith("data:") || url.startsWith("blob:") || new URL(url).origin === origin)
        return route.continue();
      external.push(url);
      return route.abort();
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await provide(page);
    expect(external, "requests that left the base origin").toEqual([]);
    expect(errors, "uncaught page errors").toEqual([]);
  },
});

export { expect };

export const productLinks = (page: import("@playwright/test").Page) =>
  page.locator('main a[href^="/produk/"]');

/** Distinct hrefs, so image and title links of one card count once. */
export async function distinctHrefs(
  locator: import("@playwright/test").Locator,
): Promise<string[]> {
  const hrefs = await locator.evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("href") ?? ""),
  );
  return [...new Set(hrefs)];
}

export async function hasHorizontalOverflow(page: import("@playwright/test").Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );
}
