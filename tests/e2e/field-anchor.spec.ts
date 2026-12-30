import { expect, test } from "@playwright/test";
import type { LineageViewerElement } from "../../src/index.js";

for (const direction of ["LR", "RL", "TB", "BT"] as const) {
  test(`a selected field stays in place while wide cards change density in ${direction}`, async ({
    page,
  }) => {
    await page.goto("/tests/e2e/fixtures/edge-events.html?mode=column");
    const viewer = page.locator("lineage-viewer");
    const result = await viewer.evaluate(async (v: LineageViewerElement, direction) => {
      const fieldId = "net_revenue_30d";
      const fields = [
        ...Array.from({ length: 199 }, (_, i) => ({ id: "f" + i })),
        { id: fieldId, dataType: "decimal(18,2)" },
      ];
      v.setOptions({ direction, semanticZoom: true, fieldDensity: "collapsed" });
      v.setData({
        nodes: ["A", "B"].map((id) => ({ id, label: id, fields })),
        edges: [{ source: "A", target: "B", sourceField: fieldId, targetField: fieldId }],
      });
      v.zoomBy(0.01);
      v.selectField("B", fieldId);
      v.focusField("B", fieldId);
      const row = () => v.shadowRoot!.querySelector<SVGGElement>(".field-row[data-selected]")!;
      const anchor = () => {
        const rect = row().querySelector("foreignObject")!.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      };
      const canvas = v.getBoundingClientRect();
      const center = anchor();
      const name = row().querySelector<HTMLElement>(".field-name")!;
      const label = {
        visible: name.scrollWidth <= name.clientWidth,
        title: row().querySelector<HTMLElement>(".field-columns")!.title,
        accessible: row().getAttribute("aria-label"),
        exported: (await (await v.exportSvg({ scope: "scene" })).text()).includes(fieldId),
      };
      v.zoomBy(1.25);
      const card = v.getSceneOverview()!.nodes.find((n) => n.id === "B")!;
      // A manually panned camera should not jump back to the center either.
      v.centerViewport(card.x + card.width / 2 + 30, card.y + 10);
      const before = anchor();
      const positions = [];
      v.setNodeFieldDensity("B", "all");
      positions.push(anchor());
      const count = v.shadowRoot!.querySelectorAll('[data-node-id="B"] .field-row').length;
      v.setNodeFieldDensity("A", "all");
      positions.push(anchor());
      v.setNodeFieldDensity("B", "collapsed");
      positions.push(anchor());
      v.setOptions({ fieldDensity: "all" });
      positions.push(anchor());
      v.setOptions({ fieldDensity: "related" });
      positions.push(anchor());
      return {
        count,
        label,
        scale: v.getViewportTransform()!.scale,
        centered: Math.hypot(
          center.x - canvas.x - canvas.width / 2,
          center.y - canvas.y - canvas.height / 2,
        ),
        drift: Math.max(...positions.map((p) => Math.hypot(p.x - before.x, p.y - before.y))),
      };
    }, direction);
    expect(result.count).toBe(200);
    expect(result.label).toEqual({
      visible: true,
      title: "net_revenue_30d (decimal(18,2))",
      accessible: "net_revenue_30d (decimal(18,2))",
      exported: true,
    });
    expect(result.scale).toBe(1.25);
    expect(result.centered).toBeLessThan(1);
    expect(result.drift).toBeLessThan(1);
  });
}

test("explicit focus survives density changes without selecting the field", async ({ page }) => {
  await page.goto("/tests/e2e/fixtures/edge-events.html?mode=column");
  const viewer = page.locator("lineage-viewer");
  await viewer.evaluate((v: LineageViewerElement) => {
    v.selectNode("b");
    v.focusField("a", "total");
    v.setOptions({ fieldDensity: "collapsed" });
    v.setNodeFieldDensity("a", "all");
    v.setNodeFieldDensity("a", null);
  });
  await expect(viewer.locator(".node[data-selected]")).toHaveAttribute("data-node-id", "b");
  await expect(viewer.locator(".field-row")).toHaveCount(1);
  await expect(viewer.locator(".field-row")).toHaveAttribute("data-field-id", "total");
  await viewer.evaluate((v: LineageViewerElement) => v.focusField("a", "amount"));
  await expect(viewer.locator(".field-row")).toHaveAttribute("data-field-id", "amount");
  await expect(viewer.locator(".field-row[data-selected]")).toHaveCount(0);
});
