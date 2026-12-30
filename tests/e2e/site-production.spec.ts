import { expect, test } from "@playwright/test";
import { demos } from "../../site/src/demo-registry.js";

for (const path of ["/", "/demo.html?id=basic", "/playground.html"] as const) {
  test(`production site registers and renders lineage-viewer at ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("lineage-viewer")).toBeVisible();
    await expect(page.locator("lineage-viewer .node").first()).toBeVisible();

    const viewerState = await page.locator("lineage-viewer").evaluate((viewer) => ({
      isDefined: customElements.get("lineage-viewer") !== undefined,
      hasShadowRoot: viewer.shadowRoot !== null,
      nodeCount: viewer.shadowRoot?.querySelectorAll(".node").length ?? 0,
    }));
    expect(viewerState.isDefined).toBe(true);
    expect(viewerState.hasShadowRoot).toBe(true);
    expect(viewerState.nodeCount).toBeGreaterThan(0);
  });
}

for (const language of ["zh-CN", "en"] as const) {
  test(`production gallery serves every thumbnail and opens each ${language} example`, async ({
    page,
  }) => {
    await page.goto(`/?lang=${language}`);
    const cards = page.locator("#demos article");
    const images = cards.locator("img");
    await expect(images).toHaveCount(demos.length);
    expect(
      await images.evaluateAll(async (elements) => {
        const previews = elements as HTMLImageElement[];
        for (const preview of previews) preview.loading = "eager";
        await Promise.all(previews.map((image) => image.decode()));
        return previews.every((image) => image.naturalWidth === 720);
      }),
    ).toBe(true);
    const urls = await cards
      .locator("a")
      .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
    expect(new Set(urls).size).toBe(demos.length * 2);
    for (const url of urls) {
      const response = await page.goto(url);
      expect(response?.status()).toBe(200);
      await expect(page.locator("lineage-viewer .node").first()).toBeVisible();
      const params = new URL(url).searchParams;
      expect(params.get("lang")).toBe(language);
      if (params.has("demo")) {
        await expect(
          page.locator("select").filter({ has: page.locator('option[value="large-graph"]') }),
        ).toHaveValue(params.get("demo")!);
      }
    }
  });
}
