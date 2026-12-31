import { expect, test } from "@playwright/test";
import type { LineageEdgeClickEventDetail, LineageViewerElement } from "../../src/index.js";

const reports = {
  nodes: ["sales", "units", "campaign", "weekly", "daily"].map((id) => ({ id, label: id })),
  edges: [
    { id: "one", source: "sales", target: "campaign", label: "one" },
    { id: "two", source: "sales", target: "weekly", label: "two" },
    { id: "three", source: "sales", target: "daily", label: "three" },
    { id: "four", source: "units", target: "daily", label: "four" },
  ],
};

test("orthogonal card preview isolates direct wires without changing the trace or export", async ({
  page,
}) => {
  await page.goto("/tests/e2e/fixtures/edge-events.html");
  const viewer = page.locator("lineage-viewer");
  const weekly = viewer.locator('[data-node-id="weekly"]');
  const daily = viewer.locator('[data-node-id="daily"]');
  const direct = viewer.locator(".edge[data-incident]");
  const marker = viewer.locator("marker");
  await viewer.evaluate((v: LineageViewerElement, data) => v.setData(data), reports);
  await weekly.hover();
  await expect(direct).toHaveCount(0);
  await expect(marker).toHaveAttribute("markerWidth", "7");
  await page.mouse.move(0, 0);
  await viewer.evaluate((v: LineageViewerElement) => {
    v.setOptions({
      edgeRouting: "orthogonal",
      highlightMode: "downstream",
      showEdgeLabels: true,
    });
    v.selectNode("sales");
    v.inspectEdgeById("four");
  });
  const snapshot = () =>
    viewer.evaluate(async (v: LineageViewerElement) => {
      const exported = await (await v.exportSvg({ scope: "scene" })).text();
      return {
        camera: v.getViewportTransform(),
        selected: v.selectedNodeId,
        svg: exported.replace(/lineage-export-\d+-/g, "export-"),
      };
    });
  const initial = await snapshot();
  expect(initial.svg).toContain('markerWidth="10"');
  await expect(marker).toHaveAttribute("markerWidth", "10");
  await weekly.locator(".node-title").hover();
  await expect(direct).toHaveAttribute("data-edge-target", "weekly");
  await expect(direct).toHaveCSS("opacity", "1");
  await expect(viewer.locator(".edge-label[data-incident]")).toHaveText("two");
  await expect(viewer.locator('.edge[data-edge-target="campaign"]')).toHaveCSS("opacity", "0.22");
  await expect(viewer.locator(".edge[data-inspected]")).toHaveCSS("opacity", "0.22");
  expect(await snapshot()).toEqual(initial);
  await daily.hover();
  await expect(direct).toHaveCount(2);
  await expect(viewer.locator('.edge[data-edge-target="weekly"]')).toHaveCSS("opacity", "0.22");
  await viewer.locator('[data-node-id="sales"]').hover();
  await expect(direct).toHaveCount(3);
  await page.mouse.move(0, 0);
  await expect(direct).toHaveCount(0);
  await expect(viewer.locator(".edge[data-inspected]")).toHaveCSS("opacity", "1");
  await expect(viewer.locator(".edge[data-highlighted]")).toHaveCount(3);
  expect(await snapshot()).toEqual(initial);
});

test("orthogonal preview responds to keyboard focus, ignores touch, and clears on replacement", async ({
  page,
}) => {
  await page.goto("/tests/e2e/fixtures/edge-events.html");
  const viewer = page.locator("lineage-viewer");
  await viewer.evaluate((v: LineageViewerElement) => {
    v.setOptions({ edgeRouting: "orthogonal" });
    // Hosts can make selected cards keyboard reachable without adding a tab stop for every card.
    v.shadowRoot!.querySelector(".node")!.setAttribute("tabindex", "0");
  });
  const preview = viewer.locator(".scene[data-preview]");
  await page.keyboard.press("Tab");
  await expect(preview).toHaveCount(1);
  await page.keyboard.press("Tab");
  await expect(preview).toHaveCount(0);
  const card = viewer.locator(".node").first();
  await card.dispatchEvent("pointerover", { pointerType: "touch" });
  await expect(preview).toHaveCount(0);
  await card.hover();
  await expect(preview).toHaveCount(1);
  await viewer.evaluate((v: LineageViewerElement) => v.zoomBy(0.98));
  await card.hover({ position: { x: 8, y: 12 } });
  await expect(preview).toHaveCount(1);
  await viewer.evaluate((v: LineageViewerElement) => {
    v.setData({ nodes: [{ id: "new", label: "New" }], edges: [] });
  });
  await expect(preview).toHaveCount(0);
});

for (const direction of ["LR", "RL", "TB", "BT"]) {
  test(`orthogonal ${direction} ports, pointer hits and SVG share all four report routes`, async ({
    page,
  }) => {
    await page.goto(`/tests/e2e/fixtures/edge-events.html?direction=${direction}`);
    const viewer = page.locator("lineage-viewer");
    const { live, exported } = await viewer.evaluate(async (v: LineageViewerElement, data) => {
      v.setOptions({
        edgeRouting: "orthogonal",
        portStyle: "circle",
        nodeWidth: 224,
        nodeHeight: 94,
        nodeGap: 42,
        layerGap: 80,
      });
      v.setData(data);
      const geometry = (root: ParentNode) => ({
        paths: Array.from(root.querySelectorAll("path[marker-end]"), (p) => p.getAttribute("d")),
        ports: Array.from(root.querySelectorAll("circle"), (c) => [
          c.parentElement!.getAttribute("transform"),
          c.getAttribute("cx"),
          c.getAttribute("cy"),
        ]),
      });
      const svg = await (await v.exportSvg({ scope: "scene" })).text();
      return {
        live: geometry(v.shadowRoot!),
        exported: geometry(new DOMParser().parseFromString(svg, "image/svg+xml")),
      };
    }, reports);
    expect(exported).toEqual(live);
    expect(live.paths).toHaveLength(4);
    expect(live.paths.some((path) => path?.includes("Q"))).toBe(true);
    expect(new Set(live.ports.map((port) => port.join("/"))).size).toBe(8);

    const vertical = direction === "TB" || direction === "BT";
    for (const { source, target } of reports.edges) {
      const path = viewer.locator(
        `.edge[data-edge-source="${source}"][data-edge-target="${target}"]`,
      );
      const points = await path.evaluate((p: SVGPathElement, vertical) => {
        const length = p.getTotalLength();
        // Hit the painted centerline and the wider transparent strokes at both ports.
        return [12, length / 2, length - 18].map((distance, i) => {
          const point = p.getPointAtLength(distance);
          if (i !== 1) {
            if (vertical) point.x += 3;
            else point.y += 3;
          }
          const { x, y } = point.matrixTransform(p.getScreenCTM()!);
          return { x, y };
        });
      }, vertical);
      for (const { x, y } of points) await page.mouse.click(x, y);
      await expect(path).toHaveAttribute("data-inspected", "");
    }
    const ids = await page.evaluate(() => {
      const { edges } = window as unknown as { edges: LineageEdgeClickEventDetail[] };
      return edges.map((detail) => detail.edge.id);
    });
    expect(ids).toEqual(reports.edges.flatMap(({ id }) => [id, id, id]));
  });
}
