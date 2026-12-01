import { test, expect } from "@playwright/test";
import { getLocalizedDemoData } from "../../site/src/demo-registry.js";

for (const [width, height] of [
  [1440, 1024],
  [1920, 1080],
  [2560, 1440],
  [390, 844],
] as const) {
  for (const language of ["zh-CN", "en"] as const) {
    for (const theme of ["light", "dark"] as const) {
      test(`workbench surfaces at ${width}×${height} · ${language} · ${theme}`, async ({
        browser,
      }) => {
        const page = await browser.newPage({
          viewport: { width, height },
          hasTouch: width === 390,
          colorScheme: theme,
        });
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        try {
          const demos = getLocalizedDemoData(language);
          const paths = [
            ...demos.map((d) => "/site/demo.html?id=" + d.id + "&lang=" + language),
            "/site/playground.html?lang=" + language,
            "/examples/production-host-min/?lang=" + language,
          ];
          for (const path of paths)
            await test.step(path, async () => {
              await page.goto(path);
              const viewer = page.locator("lineage-viewer");
              await expect(viewer.locator(".node").first()).toBeVisible();
              await expect(page.locator("html")).toHaveAttribute("lang", language);
              expect(
                await page.evaluate(() => document.documentElement.scrollWidth),
              ).toBeLessThanOrEqual(width);
              const color = await viewer
                .locator("svg")
                .first()
                .evaluate((svg) => getComputedStyle(svg).backgroundColor);
              expect(color).toBe(theme === "dark" ? "rgb(23, 28, 32)" : "rgb(247, 248, 248)");
              const bounds = await viewer.boundingBox();
              expect(bounds!.width).toBeGreaterThan(width * (width === 390 ? 0.88 : 0.48));
              if (width === 390 && path.includes("id=column-transform")) {
                await viewer.locator(".field-row").first().tap();
                await expect(page.locator(".wb-inspector")).toBeVisible();
                await page.locator(".inspector-heading button").tap();
                await expect(page.locator(".wb-inspector")).toBeHidden();
              }
            });
          expect(errors).toEqual([]);
        } finally {
          await page.close();
        }
      });
    }
  }
}
