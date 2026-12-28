import { defineConfig } from "@playwright/test";

/**
 * Browser specs for the generated main site, run against a SYNTHETIC fixture.
 * No webServer is started here: build and serve the fixture yourself first.
 *
 *   npm run main-site:fixture -- --out /absolute/fixture-dir
 *   npm run main-site:site -- build --data /absolute/fixture-dir --out /absolute/site-out
 *   npm run main-site:site -- serve --dir /absolute/site-out --port 3200
 *   npx playwright test -c playwright.main-site.config.ts
 *
 * MAIN_SITE_BASE_URL overrides the default http://127.0.0.1:3200. Leads and
 * WhatsApp flags stay unset (leads disabled). The default config's testDir is
 * ./tests, so these specs (./tests-main-site) never run with `npx playwright test`.
 */
const baseURL = process.env.MAIN_SITE_BASE_URL || "http://127.0.0.1:3200";

export default defineConfig({
  testDir: "./tests-main-site",
  testMatch: "**/*.spec.ts",
  outputDir: "./test-results/main-site",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: "list",
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    {
      name: "desktop",
      use: { browserName: "chromium", viewport: { width: 1440, height: 900 } },
    },
    {
      name: "mobile",
      use: {
        browserName: "chromium",
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
