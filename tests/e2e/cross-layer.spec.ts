import { expect, test } from "@playwright/test";
import type { LineageEdgeClickEventDetail, LineageViewerElement } from "../../src/index.js";

for (const direction of ["LR", "RL", "TB", "BT"] as const) {
  test(`direct and two-hop field dependencies are separately clickable in ${direction}`, async ({
    page,
  }) => {
    await page.goto("/tests/e2e/fixtures/edge-events.html?mode=column&direction=" + direction);
    const viewer = page.locator("lineage-viewer");
    const log = await viewer.evaluateHandle((v: LineageViewerElement) => {
      const ids: string[] = [];
      v.addEventListener("lineage-edge-click", (event) =>
        ids.push((event as CustomEvent<LineageEdgeClickEventDetail>).detail.edge.id!),
      );
      v.setOptions({ showEdgeLabels: true });
      v.setData({
        nodes: ["A", "B", "C"].map((id) => ({ id, label: id, fields: [{ id: "x" }] })),
        edges: ["AB", "BC", "AC"].map((id) => ({
          id,
          source: id[0]!,
          target: id[1]!,
          sourceField: "x",
          targetField: "x",
          label: id,
        })),
      });
      v.fitView();
      return ids;
    });
    const direct = viewer.locator('.edge[data-edge-source="A"][data-edge-target="C"]');
    await expect(direct).toHaveCount(1);
    const check = async () => {
      const routes = await viewer.evaluate((v: LineageViewerElement) => {
        const root = v.shadowRoot!;
        // Use scene coordinates. Browser client rects can include the stroke at a port.
        const cards = v.getSceneOverview()!.nodes;
        const hits = new Map(
          Array.from(root.querySelectorAll(".edge-hit-area"), (h) => [
            h.getAttribute("data-edge-key"),
            h.getAttribute("d"),
          ]),
        );
        return Array.from(root.querySelectorAll<SVGPathElement>(".edge"), (path) => {
          const length = path.getTotalLength();
          // Exclude the exact endpoints where each wire meets its two cards.
          for (let i = 1; i < length; i++) {
            const p = path.getPointAtLength(i);
            if (
              cards.some(
                (r) =>
                  p.x > r.x + 0.1 &&
                  p.x < r.x + r.width - 0.1 &&
                  p.y > r.y + 0.1 &&
                  p.y < r.y + r.height - 0.1,
              )
            )
              return "obstructed";
          }
          return hits.get(path.getAttribute("data-edge-key")) === path.getAttribute("d")
            ? "clear"
            : "miss";
        });
      });
      expect(routes).toEqual(["clear", "clear", "clear"]);
    };
    await check();
    for (const id of ["AB", "BC", "AC"]) {
      const pos = await viewer
        .locator(`.edge[data-edge-source="${id[0]}"][data-edge-target="${id[1]}"]`)
        .evaluate((path: SVGPathElement) => {
          const p = path
            .getPointAtLength(path.getTotalLength() / 2)
            .matrixTransform(path.getScreenCTM()!);
          return { x: p.x, y: p.y };
        });
      await page.mouse.click(pos.x, pos.y);
      expect((await log.jsonValue()).at(-1)).toBe(id);
    }
    const before = await direct.getAttribute("d");
    const source = await viewer.evaluate(async (v: LineageViewerElement) =>
      (await v.exportSvg({ scope: "scene" })).text(),
    );
    expect(source).toContain(`d="${before}"`);
    await viewer.evaluate((v: LineageViewerElement) => {
      v.setNodeFieldDensity("B", "collapsed");
      v.fitView();
    });
    await check();
    await viewer.evaluate((v: LineageViewerElement) => v.focusEdgeById("AC"));
    const offset = await viewer
      .locator(".edge-label")
      .filter({ hasText: "AC" })
      .evaluate((label: SVGTextElement) => {
        const p = new DOMPoint(
          Number(label.getAttribute("x")),
          Number(label.getAttribute("y")),
        ).matrixTransform(label.getScreenCTM()!);
        const rect = label.ownerSVGElement!.getBoundingClientRect();
        return Math.hypot(p.x - rect.x - rect.width / 2, p.y - rect.y - rect.height / 2);
      });
    expect(offset).toBeLessThan(1);
  });
}
