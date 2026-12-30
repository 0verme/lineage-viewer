import { defineConfig, devices } from "@playwright/test";

const crossBrowser = [
  "appearance.spec.ts",
  "export.spec.ts",
  "integration-blockers.spec.ts",
  "minimap.spec.ts",
  "minimap-large.spec.ts",
  "scene-window.spec.ts",
  "cross-layer.spec.ts",
  "field-anchor.spec.ts",
  "workbench-p2.spec.ts",
  "workbench-folding.spec.ts",
];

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
      testMatch: crossBrowser,
      use: { ...devices["Desktop Safari"] },
    },
    {
      name: "firefox-export",
      testMatch: crossBrowser,
      use: { ...devices["Desktop Firefox"] },
    },
  ],
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 4173",
    url: "http://127.0.0.1:4173/tests/e2e/fixtures/smoke.html",
    reuseExistingServer: !process.env["CI"],
  },
});
