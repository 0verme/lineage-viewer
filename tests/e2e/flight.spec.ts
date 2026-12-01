import { expect, test, type Page } from "@playwright/test";
import type { LineageViewerElement } from "../../src/index.js";

const url = "/site/demo.html?id=lineage-flow&lang=en";
const viewer = (page: Page) => page.locator("lineage-viewer");

test("replay hands mapped fields to the next hop, then leaves just the selected trace", async ({
  page,
}) => {
  await page.goto(url);
  const host = viewer(page);
  await expect(host.locator(".node")).toHaveCount(6);
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page.getByRole("button", { name: "Replay trace" }).click();
  const sources = () =>
    host
      .locator(".edge[data-flowing]")
      .evaluateAll((paths) => paths.map((p) => p.getAttribute("data-edge-source")));
  expect(await sources()).toEqual(["raw_orders", "raw_orders"]);
  await page.clock.runFor(1504);
  expect(await sources()).toEqual(expect.arrayContaining(["stg_orders", "order_returns"]));
  await page.clock.runFor(1504);
  expect(await sources()).toContain("fact_sales");
  await page.clock.runFor(3000);
  await expect(host.locator(".flow-flier, [data-flowing], [data-flight-pending]")).toHaveCount(0);
  await expect(host.locator(".edge[data-highlighted]")).toHaveCount(6);
  expect(await host.evaluate((e: LineageViewerElement) => e.selectedField)).toEqual({
    nodeId: "raw_orders",
    fieldId: "amount",
  });
  await expect.poll(() => host.evaluate((e) => e.shadowRoot!.getAnimations().length)).toBe(0);
  await page.getByLabel("Highlight").selectOption("upstream");
  await host.evaluate((e: LineageViewerElement) =>
    e.selectField("sales_dashboard", "total_revenue"),
  );
  await expect(host.locator('.flow-flier[data-flow-direction="reverse"]')).toHaveCount(2);
  expect(await sources()).toEqual(["fact_sales", "fact_sales"]);
});

test("the beak follows the real tangent in every layout, forwards and backwards", async ({
  page,
}) => {
  await page.goto(url);
  const host = viewer(page);
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  for (const direction of ["LR", "RL", "TB", "BT"] as const) {
    for (const reverse of [false, true]) {
      await host.evaluate(
        (e: LineageViewerElement, { direction, reverse }) => {
          e.setOptions({
            direction,
            viewMode: "table",
            highlightMode: reverse ? "upstream" : "downstream",
          });
          e.setData({
            nodes: [
              { id: "s", label: "Source" },
              { id: "t", label: "Target" },
            ],
            edges: [{ source: "s", target: "t" }],
          });
          e.selectNode(reverse ? "t" : "s");
          e.replayFlowAnimation();
        },
        { direction, reverse },
      );
      await page.clock.runFor(320);
      const pose = await host.evaluate((e: LineageViewerElement) => {
        const bird = e.shadowRoot!.querySelector<SVGGElement>(".flow-flier")!;
        const path = e.shadowRoot!.querySelector<SVGPathElement>(".edge")!;
        const m = bird.transform.baseVal.consolidate()!.matrix;
        const a = path.getPointAtLength(0),
          b = path.getPointAtLength(path.getTotalLength());
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        return {
          alignment: (m.a * (b.x - a.x) + m.b * (b.y - a.y)) / len,
          marker: path.hasAttribute("marker-end"),
          source: path.dataset["edgeSource"],
          x: m.e,
          y: m.f,
        };
      });
      expect(pose.alignment * (reverse ? -1 : 1)).toBeGreaterThan(0.98);
      expect(pose.marker).toBe(true);
      expect(pose.source).toBe("s");
      await page.clock.runFor(160);
      const delta = await host.locator(".flow-flier").evaluate((b, p) => {
        const m = (b as SVGGElement).transform.baseVal.consolidate()!.matrix;
        return (m.e - p.x) * m.a + (m.f - p.y) * m.b;
      }, pose);
      expect(delta).toBeGreaterThan(0);
    }
  }
});

test("flight stays bounded through fan-out, dense traces, replacement and teardown", async ({
  page,
}) => {
  await page.goto(url);
  const host = viewer(page);
  const counts = await host.evaluate((e: LineageViewerElement) => {
    const star = (n: number) => ({
      nodes: Array.from({ length: n + 1 }, (_, i) => ({ id: String(i), label: String(i) })),
      edges: Array.from({ length: n }, (_, i) => ({ source: "0", target: String(i + 1) })),
    });
    const count = () => e.shadowRoot!.querySelectorAll(".flow-flier").length;
    e.setOptions({ viewMode: "table", highlightMode: "downstream" });
    e.setData(star(48));
    e.selectNode("0");
    const capped = count();
    e.setData(star(120));
    e.replayFlowAnimation();
    const dense = count(),
      staticEdges = e.shadowRoot!.querySelectorAll(".edge[data-highlighted]").length;
    e.setData(star(8));
    e.replayFlowAnimation();
    e.selectNode("1");
    const switched = count();
    e.selectNode("0");
    e.setOptions({ direction: "BT" });
    const relayout = count();
    e.replayFlowAnimation();
    e.remove();
    return { capped, dense, staticEdges, switched, relayout, detached: count() };
  });
  expect(counts).toEqual({
    capped: 3,
    dense: 0,
    staticEdges: 120,
    switched: 0,
    relayout: 0,
    detached: 0,
  });
});

test("motion preferences, hidden documents and invalid geometry settle an active flight", async ({
  page,
}) => {
  await page.goto(url);
  const host = viewer(page);
  await host.evaluate((e: LineageViewerElement) => e.replayFlowAnimation());
  await expect(host.locator(".flow-flier")).toHaveCount(2);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(host.locator(".flow-flier, [data-flight-pending], [data-flowing]")).toHaveCount(0);
  await host.evaluate((e: LineageViewerElement) => e.replayFlowAnimation());
  await expect(host.locator(".flow-flier")).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await host.evaluate((e: LineageViewerElement) => {
    e.replayFlowAnimation();
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(host.locator(".flow-flier, [data-flowing], [data-flight-pending]")).toHaveCount(0);
  await host.evaluate((e: LineageViewerElement) => {
    Reflect.deleteProperty(document, "hidden");
    e.shadowRoot!.querySelector(".edge[data-highlighted]")!.setAttribute("d", "M0 0");
    e.replayFlowAnimation();
  });
  await expect(host.locator(".flow-flier, [data-flowing], [data-flight-pending]")).toHaveCount(0);
  await expect(host.locator(".edge[data-highlighted]")).toHaveCount(6);
});

test("both-direction flight visits a cycle and a self-loop once and releases its frame", async ({
  page,
}) => {
  await page.goto(url);
  const host = viewer(page);
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  const snapshot = await host.evaluateHandle((e: LineageViewerElement) => {
    e.clearSelection();
    const pending = new Set<number>();
    const request = window.requestAnimationFrame.bind(window),
      cancel = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => {
      const id = request((t) => {
        pending.delete(id);
        cb(t);
      });
      pending.add(id);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      pending.delete(id);
      cancel(id);
    };
    e.setOptions({ viewMode: "table", showSelfLoops: true, highlightMode: "both" });
    e.setData({
      nodes: ["a", "b", "c", "d"].map((id) => ({ id, label: id })),
      edges: [
        ["a", "b"],
        ["b", "c"],
        ["c", "d"],
        ["d", "b"],
        ["c", "c"],
      ].map(([source, target]) => ({ source: source!, target: target! })),
    });
    const visited: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records)
        for (const bird of record.addedNodes)
          if (bird instanceof SVGGElement && bird.matches(".flow-flier"))
            visited.push(bird.dataset["flowEdgeKey"]!);
    });
    observer.observe(e.shadowRoot!.querySelector(".flow-particles")!, { childList: true });
    e.selectNode("b");
    return { visited, pending, observer };
  });
  await expect(host.locator('.flow-flier[data-flow-direction="forward"]')).toHaveCount(1);
  await expect(host.locator('.flow-flier[data-flow-direction="reverse"]')).toHaveCount(2);
  await page.clock.runFor(6000);
  expect(
    await snapshot.evaluate(({ visited, pending }) => [
      visited.length,
      new Set(visited).size,
      pending.size,
    ]),
  ).toEqual([5, 5, 0]);
  await host.evaluate((e: LineageViewerElement) => {
    e.replayFlowAnimation();
    e.destroy();
  });
  expect(
    await snapshot.evaluate(({ pending, observer }) => {
      observer.disconnect();
      return pending.size;
    }),
  ).toBe(0);
  await snapshot.dispose();
});
