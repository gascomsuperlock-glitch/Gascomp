import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3100";
const databaseURL = "http://127.0.0.1:3101";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? "list" : "html",
  use: { baseURL, trace: "on-first-retry" },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-chromium", use: { ...devices["Pixel 5"] } },
  ],
  webServer: [
    {
      command: "node tests/refusing-database.mjs",
      url: databaseURL,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
      url: baseURL,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
      // Every feature is open, but the database refuses all requests. The app then uses its bundled
      // catalog, so the claim form has products. These values win over .env.local, so no test can
      // reach a real project.
      env: {
        GASCOMP_AI_ASSISTANCE_ENABLED: "false",
        GASCOMP_DATA_SERVICE: "supabase",
        SUPABASE_URL: databaseURL,
        SUPABASE_PUBLISHABLE_KEY: "test-only",
        SUPABASE_SECRET_KEY: "test-only",
      },
    },
  ],
});
