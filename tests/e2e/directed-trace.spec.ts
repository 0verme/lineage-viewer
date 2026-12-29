import { expect, test } from "@playwright/test";
import type { LineageViewerElement } from "../../src/index.js";

test("workbench separates both directions from connected inputs and preserves local export", async ({
  page,
}) => {
  await page.goto("/site/demo.html?id=column-transform&lang=en");
  const viewer = page.locator("lineage-viewer");
  const mode = page.getByLabel("Highlight", { exact: true });
  const scope = page.getByLabel("Analysis scope");
  const highlighted = viewer.locator(".column-edge[data-highlighted]");
  const sibling = viewer.locator('.field-row[data-field-id="last_name"]');

  await viewer.locator('.field-row[data-field-id="first_name"]').click();
  await expect(mode).toHaveValue("both");
  await expect(highlighted).toHaveCount(1);
  await expect(highlighted).toHaveAttribute("data-edge-source-field", "first_name");
  await expect(sibling).toHaveAttribute("data-dimmed", "");
  await expect(page.locator(".inspect-body")).toContainText("Upstream · 0");
  await expect(page.locator(".inspect-body")).toContainText("Downstream · 1");

  await mode.selectOption("connected");
  await expect(highlighted).toHaveCount(2);
  await expect(sibling).toHaveAttribute("data-highlighted", "");
  await scope.selectOption("both");
  await expect(mode).toHaveValue("both");
  await expect(viewer.locator(".column-edge")).toHaveCount(1);
  const exported = await viewer.evaluate(async (el: LineageViewerElement) => {
    const svg = await (await el.exportSvg({ scope: "local" })).text();
    return new DOMParser()
      .parseFromString(svg, "image/svg+xml")
      .querySelectorAll("path[marker-end]").length;
  });
  expect(exported).toBe(1);
  await scope.selectOption("full");
  await expect(highlighted).toHaveCount(1);
  await page.getByLabel("Field density").selectOption("related");
  await expect(sibling).toHaveCount(0);
  await viewer.evaluate((el: LineageViewerElement) => el.setOptions({ directedTrace: false }));
  await expect(sibling).toHaveAttribute("data-highlighted", "");
  await expect(highlighted).toHaveCount(2);
});
