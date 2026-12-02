import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  testIgnore: "site-production.spec.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env["CI"]),
  retries: process.env["CI"] ? 2 : 0,
  reporter: process.env["CI"] ? "github" : "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "webkit-export",
      testMatch: ["export.spec.ts", "integration-blockers.spec.ts", "minimap.spec.ts"],
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "firefox-export",
      testMatch: ["export.spec.ts", "integration-blockers.spec.ts", "minimap.spec.ts"],
      use: { ...devices["Desktop Firefox"] },
    },
  ],
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 4173",
    url: "http://127.0.0.1:4173/tests/e2e/fixtures/smoke.html",
    reuseExistingServer: !process.env["CI"],
  },
});
