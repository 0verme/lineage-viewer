import { test, expect } from "@playwright/test";
import type { LineageEdgeClickEventDetail, LineageViewerElement } from "../../src/index.js";

for (const viewMode of ["table", "column", "mixed"] as const) {
  test(`real pointer preserves relationship identity in ${viewMode} view`, async ({ page }) => {
    await page.goto("/site/demo.html?id=mixed-lineage&lang=en");
    const viewer = page.locator("lineage-viewer");
    const events = await viewer.evaluateHandle((el: LineageViewerElement, mode) => {
      el.setData({
        nodes: ["a", "b", "c"].map((id) => ({ id, label: id, fields: [{ id: "amount" }] })),
        edges: [
          { id: "table-ab", source: "a", target: "b" },
          {
            id: "field-bc",
            source: "b",
            target: "c",
            sourceField: "amount",
            targetField: "amount",
            transformType: "transform",
            expression: "amount / 100",
          },
        ],
      });
      el.setOptions({ viewMode: mode });
      const details: LineageEdgeClickEventDetail[] = [];
      el.addEventListener("lineage-edge-click", (ev) =>
        details.push((ev as CustomEvent<LineageEdgeClickEventDetail>).detail),
      );
      return details;
    }, viewMode);
    const edges = viewer.locator(".edge");
    await expect(edges).toHaveCount(viewMode === "column" ? 1 : 2);
    await viewer.scrollIntoViewIfNeeded();
    for (const [index, edge] of (await edges.all()).entries()) {
      const point = await edge.evaluate((path: SVGPathElement) => {
        const pos = path
          .getPointAtLength(path.getTotalLength() / 2)
          .matrixTransform(path.getScreenCTM()!);
        return {
          x: pos.x,
          y: pos.y,
          key: path.dataset["edgeKey"],
          source: path.dataset["edgeSource"],
        };
      });
      await page.mouse.click(point.x, point.y);
      const details = await events.jsonValue();
      expect(details).toHaveLength(index + 1);
      const mapped = viewMode !== "table" && point.source === "b";
      expect(details[index]).toMatchObject({
        edgeKey: point.key,
        source: { nodeId: point.source, fieldId: mapped ? "amount" : null },
        target: { nodeId: point.source === "a" ? "b" : "c", fieldId: mapped ? "amount" : null },
        expression: mapped ? "amount / 100" : null,
        transformType: mapped ? "transform" : null,
      });
      if (mapped || point.source === "a")
        expect(details[index]?.edge.id).toBe(mapped ? "field-bc" : "table-ab");
      await page.mouse.move(point.x, point.y);
      await page.mouse.down();
      await page.mouse.move(point.x + 20, point.y + 12, { steps: 4 });
      await page.mouse.up();
      expect(await events.jsonValue()).toHaveLength(index + 1);
    }
  });
}
