import { expect, test } from "@playwright/test";
import type { LineageViewerElement } from "../../src/index.js";

test("host tokens, business status and type metadata survive selection and replacement", async ({
  page,
}) => {
  await page.goto("/examples/vanilla/");
  const viewer = page.locator("lineage-viewer");
  await viewer.evaluate((el) => {
    el.parentElement!.style.cssText =
      "--lineage-node-selected-border:rgb(10, 100, 92); --lineage-node-warning-border:rgb(170, 89, 14); --lineage-node-radius:12px; --lineage-color-scheme:dark";
    const api = el as LineageViewerElement;
    api.data = {
      nodes: [
        {
          id: "audit",
          label: "Audit",
          type: "custom",
          status: "warning",
          layer: "STG",
          metadata: { kind: "database", schema: "billing" },
        },
      ],
      edges: [],
    };
    api.selectNode("audit");
  });
  const icon = viewer.locator(".asset-icon");
  const db = await icon.getAttribute("d");
  await expect(viewer.locator(".node-heading")).toHaveAttribute(
    "title",
    /database · billing · STG/,
  );
  await expect(viewer.locator(".node-surface")).toHaveCSS("stroke", "rgb(10, 100, 92)");
  await expect(viewer.locator(".node-surface")).toHaveCSS("rx", "12px");
  await expect(viewer.locator(".status-mark")).toHaveCSS("stroke", "rgb(170, 89, 14)");
  await viewer.evaluate((el) => {
    (el as LineageViewerElement).setData({
      nodes: [{ id: "audit", label: "Audit", type: "custom", metadata: { kind: "constructor" } }],
      edges: [],
    });
  });
  await expect(icon).toHaveCount(1);
  expect(await icon.getAttribute("d")).not.toBe(db);
  await expect(viewer.locator(".node-heading")).toHaveAttribute("title", /constructor/);
});

test.describe("column text on touch screens", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("keeps refund_amount visible and exposes both clipped values on tap", async ({ page }) => {
    await page.goto("/examples/vanilla/");
    const viewer = page.locator("lineage-viewer");
    const longName = "跨境订单扣除退货之后的累计净销售金额";
    const longType = "timestamp with time zone";
    await viewer.evaluate(
      (el, { longName, longType }) => {
        (el as LineageViewerElement).setData({
          nodes: [
            {
              id: "orders",
              label: "Orders",
              fields: [
                { id: "refund_amount", dataType: "decimal" },
                { id: "net_revenue", label: longName, dataType: longType },
              ],
            },
          ],
          edges: [],
        });
      },
      { longName, longType },
    );
    const names = viewer.locator(".field-name");
    expect(await names.first().evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const longRow = viewer.locator('[data-field-id="net_revenue"].field-row');
    expect(
      await longRow
        .locator("span")
        .evaluateAll((spans) =>
          spans.every(
            (el) =>
              el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === "ellipsis",
          ),
        ),
    ).toBe(true);
    await longRow.tap();
    await expect(viewer.getByRole("status")).toHaveText(`${longName} (${longType})`);
    await names.first().tap();
    await expect(viewer.getByRole("status")).toHaveCount(0);
  });
});

test("inspects a relation with a real pointer and preserves the field selection", async ({
  page,
}) => {
  await page.goto("/examples/vanilla/");
  const viewer = page.locator("lineage-viewer");
  await viewer.evaluate((el) => {
    const api = el as LineageViewerElement;
    api.setOptions({ showEdgeLabels: true, layerGap: 120 });
    api.setData({
      nodes: ["a", "b"].map((id) => ({ id, label: id, fields: [{ id: "f" }] })),
      edges: [{ source: "a", target: "b", sourceField: "f", targetField: "f", label: "map" }],
    });
    api.selectField("a", "f");
  });
  const path = viewer.locator(".column-edge");
  const point = await path.evaluate((el) => {
    const edge = el as SVGPathElement;
    const p = edge
      .getPointAtLength(edge.getTotalLength() / 2)
      .matrixTransform(edge.getScreenCTM()!);
    return { x: p.x, y: p.y };
  });
  await page.mouse.click(point.x, point.y);
  await expect(path).toHaveAttribute("data-inspected", "");
  await expect(viewer.locator(".edge-label")).toHaveAttribute("data-inspected", "");
  expect(await viewer.evaluate((el) => (el as LineageViewerElement).selectedField)).toEqual({
    nodeId: "a",
    fieldId: "f",
  });
  await viewer.evaluate((el) => (el as LineageViewerElement).clearSelection());
  await expect(path).not.toHaveAttribute("data-inspected", "");
});
