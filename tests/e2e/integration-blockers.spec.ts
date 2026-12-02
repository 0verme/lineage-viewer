import { expect, test } from "@playwright/test";
import type { LineageEdgeClickEventDetail, LineageViewerElement } from "../../src/index.js";

const fixture = "/tests/e2e/fixtures/edge-events.html";

test("parallel facts retain stable IDs on their strokes, halos and host inspection", async ({
  page,
}) => {
  await page.goto(fixture);
  const viewer = page.locator("lineage-viewer");
  const log = await viewer.evaluateHandle((v: LineageViewerElement) => {
    const clicks: string[] = [];
    v.setOptions({ showEdgeLabels: true });
    v.setData({
      nodes: ["a", "b"].map((id) => ({ id, label: id })),
      edges: ["p", "q"].map((id) => ({ id, source: "a", target: "b", label: "loads" })),
    });
    v.addEventListener("lineage-edge-click", (event) =>
      clicks.push((event as CustomEvent<LineageEdgeClickEventDetail>).detail.edge.id!),
    );
    return clicks;
  });
  await expect(viewer.locator(".edge")).toHaveCount(2);
  const camera = () => viewer.evaluate((v: LineageViewerElement) => v.getViewportTransform()!);
  const before = await camera();
  for (const id of ["q", "p", "p"]) {
    await viewer.evaluate((v: LineageViewerElement, id) => v.inspectEdgeById(id), id);
    await expect(viewer.locator(".edge[data-inspected]")).toHaveCount(1);
    await expect(viewer.locator(".edge-label[data-inspected]")).toHaveCount(1);
    expect(
      await viewer
        .locator(".edge")
        .evaluateAll((paths) => paths.map((p) => p.hasAttribute("data-inspected"))),
    ).toEqual([id === "p", id === "q"]);
  }
  for (const id of ["missing", null]) {
    await viewer.evaluate((v: LineageViewerElement, id) => {
      v.inspectEdgeById("p");
      v.inspectEdgeById(id);
    }, id);
    await expect(viewer.locator("[data-inspected]")).toHaveCount(0);
  }
  expect(await camera()).toEqual(before);
  expect(await log.jsonValue()).toEqual([]);
  await viewer.evaluate((v: LineageViewerElement) => {
    v.zoomBy(1.2);
    v.focusEdgeById("q");
  });
  const afterFocus = await camera();
  expect(afterFocus.scale).toBeCloseTo(Math.min(4, before.scale * 1.2));
  const middle = await viewer
    .locator(".edge")
    .nth(1)
    .evaluate((path: SVGPathElement) => {
      const p = path
        .getPointAtLength(path.getTotalLength() / 2)
        .matrixTransform(path.getScreenCTM()!);
      const canvas = path.ownerSVGElement!.getBoundingClientRect();
      return [p.x - canvas.left - canvas.width / 2, p.y - canvas.top - canvas.height / 2];
    });
  expect(Math.max(...middle.map(Math.abs))).toBeLessThan(1);
  for (const [index, id] of ["p", "q"].entries()) {
    const path = viewer.locator(".edge").nth(index);
    const hit = viewer.locator(".edge-hit-area").nth(index);
    expect(await hit.getAttribute("d")).toBe(await path.getAttribute("d"));
    for (const offset of [0, 4]) {
      const point = await path.evaluate((curve: SVGPathElement, dy) => {
        const p = curve.getPointAtLength(curve.getTotalLength() / 2);
        const screen = new DOMPoint(p.x, p.y + dy).matrixTransform(curve.getScreenCTM()!);
        const target = (curve.getRootNode() as ShadowRoot).elementFromPoint(screen.x, screen.y);
        return {
          x: screen.x,
          y: screen.y,
          halo: target?.classList.contains("edge-hit-area"),
          key: target?.getAttribute("data-edge-key"),
        };
      }, offset);
      expect(point.halo).toBe(offset !== 0);
      expect(point.key).toBe(await path.getAttribute("data-edge-key"));
      await page.mouse.click(point.x, point.y);
      expect((await log.jsonValue()).at(-1)).toBe(id);
    }
  }
  expect(await log.jsonValue()).toEqual(["p", "p", "q", "q"]);
  expect(await camera()).toEqual(afterFocus);
});

test("390 × 360 fits all 100 cards and supports navigation below 0.1", async ({ page }) => {
  await page.goto(fixture);
  const viewer = page.locator("lineage-viewer");
  await viewer.evaluate((v: LineageViewerElement) => {
    v.style.cssText = "display:block;width:390px;height:360px";
    v.setOptions({ semanticZoom: true });
    const nodes = Array.from({ length: 100 }, (_, i) => ({ id: String(i), label: String(i) }));
    v.setData({
      nodes,
      edges: nodes.slice(1).map((n) => ({ id: n.id, source: "0", target: n.id })),
    });
  });
  await expect(viewer.locator("svg")).toHaveAttribute("viewBox", "0 0 390 360");
  async function checkFit() {
    const visible = await viewer.evaluate((v: LineageViewerElement) => {
      const canvas = v.getBoundingClientRect();
      return [...v.shadowRoot!.querySelectorAll(".node")].filter((n) => {
        const r = n.getBoundingClientRect();
        return (
          r.left >= canvas.left &&
          r.right <= canvas.right &&
          r.top >= canvas.top &&
          r.bottom <= canvas.bottom
        );
      }).length;
    });
    expect(visible).toBe(100);
  }
  await viewer.evaluate((v: LineageViewerElement) => v.fitView());
  await checkFit();
  const camera = () => viewer.evaluate((v: LineageViewerElement) => v.getViewportTransform()!);
  const fit = await camera();
  expect(fit.scale).toBeLessThan(0.1);
  await expect(viewer.locator("svg")).toHaveAttribute("data-detail", "far");
  await viewer.evaluate((v: LineageViewerElement) => v.zoomBy(1.2));
  expect((await camera()).scale).toBeCloseTo(1.2 * fit.scale, 10);
  await viewer.evaluate((v: LineageViewerElement) => {
    v.focusNode("99");
    v.centerViewport(100, 100);
  });
  expect((await camera()).scale).toBeCloseTo(1.2 * fit.scale, 10);
  await viewer.evaluate((v: LineageViewerElement) =>
    v.fitNodes(
      v.getSceneOverview()!.nodes.map((n) => n.id),
      { minScale: 0.001 },
    ),
  );
  await checkFit();
  await viewer.evaluate((v: LineageViewerElement) => {
    v.zoomBy(1.2);
    v.style.height = "240px";
  });
  await expect(viewer.locator("svg")).toHaveAttribute("viewBox", "0 0 390 240");
  await viewer.evaluate((v: LineageViewerElement) => v.resetView());
  await checkFit();
  await viewer.evaluate((v: LineageViewerElement) => {
    v.setOptions({ fitOnLoad: false });
    v.fitView();
    v.style.height = "180px";
  });
  await expect(viewer.locator("svg")).toHaveAttribute("viewBox", "0 0 390 180");
  await checkFit();
  const sizes = await viewer.evaluate(async (v: LineageViewerElement) => [
    (await v.exportSvg()).size,
    (await v.exportPng()).size,
  ]);
  expect(sizes.every((size) => size > 0)).toBe(true);
});

test("overlapping transparent halos pick the closer of two painted facts", async ({ page }) => {
  await page.goto(fixture);
  const viewer = page.locator("lineage-viewer");
  const log = await viewer.evaluateHandle((v: LineageViewerElement) => {
    const ids: string[] = [];
    v.addEventListener("lineage-edge-click", (event) =>
      ids.push((event as CustomEvent<LineageEdgeClickEventDetail>).detail.edge.id!),
    );
    v.setData({
      nodes: ["a", "b"].map((id) => ({ id, label: id })),
      edges: Array.from({ length: 15 }, (_, i) => ({
        id: `fact-${String(i).padStart(2, "0")}`,
        source: "a",
        target: "b",
      })),
    });
    return ids;
  });
  await expect(viewer.locator(".edge")).toHaveCount(15);
  const coords = await viewer
    .locator(".edge")
    .nth(7)
    .evaluate((path: SVGPathElement) => {
      const mid = path.getPointAtLength(path.getTotalLength() / 2);
      const p = new DOMPoint(mid.x, mid.y + 1.5).matrixTransform(path.getScreenCTM()!);
      return { x: p.x, y: p.y };
    });
  await page.mouse.click(coords.x, coords.y);
  expect(await log.jsonValue()).toEqual(["fact-07"]);
});
