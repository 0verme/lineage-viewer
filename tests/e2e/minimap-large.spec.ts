import { expect, test } from "@playwright/test";
import type { SceneOverview } from "../../src/index.js";

test("a dense MiniMap keeps the whole scene and only moves its camera during navigation", async ({
  page,
}) => {
  await page.goto("/tests/e2e/fixtures/minimap.html");
  const report = await page.evaluate(() => {
    const { viewer, map } = window.miniMapFixture.primary;
    const root = map.element.shadowRoot!;
    const dots = root.querySelector<SVGPathElement>(".map-nodes")!;
    const svg = root.querySelector("svg")!;
    const frame = root.querySelector<SVGRectElement>(".map-frame")!;
    // Supply two dense clusters with a gap, independently of the viewer's layout strategy.
    const cluster: SceneOverview = {
      width: 100_000,
      height: 50_000,
      nodes: Array.from({ length: 10_000 }, (_, i) => ({
        id: String(i),
        x: (i % 100) * 400 + (i >= 5000 ? 60_000 : 0),
        y: (Math.floor(i / 100) % 50) * 1000,
        width: 180,
        height: 64,
        shownFields: 0,
        totalFields: 0,
      })),
    };
    const draw = (scene: SceneOverview) => {
      viewer.getSceneOverview = () => scene;
      viewer.dispatchEvent(new CustomEvent("lineage-scene-change"));
    };
    draw(cluster);
    const screenToPath = dots.getScreenCTM()!.inverse().multiply(svg.getScreenCTM()!);
    const covers = (x: number, y: number) =>
      dots.isPointInFill(new DOMPoint(x, y).matrixTransform(screenToPath));
    const dense = {
      subpaths: dots.getAttribute("d")!.match(/M/g)!.length,
      covered: cluster.nodes.every((n) => covers(n.x + n.width / 2, n.y + n.height / 2)),
      gap: covers(50_000, 25_000),
    };
    viewer.centerViewport(4000, 3000);
    const observer = new MutationObserver(() => {});
    observer.observe(dots, { attributes: true });
    observer.observe(svg, { attributeFilter: ["viewBox"] });
    viewer.centerViewport(9000, 8000);
    viewer.zoomBy(1.25);
    const camera = {
      staticMutations: observer.takeRecords().length,
      x: frame.x.baseVal.value + frame.width.baseVal.value / 2,
      y: frame.y.baseVal.value + frame.height.baseVal.value / 2,
    };
    observer.disconnect();
    draw({
      ...cluster,
      width: 3_000_000,
      height: 100,
      nodes: cluster.nodes.map((n, i) => ({ ...n, x: i * 300, y: 18 })),
    });
    const chain = dots.getAttribute("d")!.match(/M/g)!.length;
    draw({ ...cluster, nodes: cluster.nodes.slice(0, 2) });
    return { dense, camera, chain, restored: dots.getBBox().width };
  });
  expect(report.dense.subpaths).toBeLessThan(200);
  expect(report.dense.covered).toBe(true);
  expect(report.dense.gap).toBe(false);
  expect(report.camera.staticMutations).toBe(0);
  expect(report.camera.x).toBeCloseTo(9000);
  expect(report.camera.y).toBeCloseTo(8000);
  expect(report.chain).toBe(1);
  expect(report.restored).toBe(580);
  await expect(page.locator("#primary .map-nodes")).not.toHaveAttribute("transform", /.+/);
});
