/* global customElements, document, requestAnimationFrame, window */
import os from "node:os";
import { chromium } from "@playwright/test";

const [origin, density = "all"] = process.argv.slice(2);
if (!origin) throw new Error("Pass a Vite dev server origin and optionally related or collapsed.");
const seed = 20261202;
function fixture(count, width, topology) {
  let state = seed;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const nodes = Array.from({ length: count }, (_, i) => ({
    id: "n" + i,
    label: "Warehouse " + i,
    type: "table",
    layer: "L" + Math.floor(i / 10),
    fields: Array.from({ length: width }, (_, f) => ({ id: "metric_" + f, dataType: "decimal" })),
  }));
  const edges = [];
  function link(a, b) {
    edges.push({ source: nodes[a].id, target: nodes[b].id });
    for (let f = 0; f < Math.min(3, width); f++)
      edges.push({
        source: nodes[a].id,
        target: nodes[b].id,
        sourceField: "metric_" + f,
        targetField: "metric_" + ((f + 1) % 3),
        transformType: "transform",
        expression: "round(amount, 2)",
      });
  }
  for (let i = 1; i < count; i++) {
    if (topology === "fan") {
      if (i < count - 1) {
        link(0, i);
        link(i, count - 1);
      }
    } else if (topology === "chain" || topology === "cycle") link(i - 1, i);
    else if (i >= 10) link(i - 10 + Math.floor(random() * Math.min(i, 10)), i);
    else link(0, i);
  }
  if (topology === "cycle") link(count - 1, 0);
  return { nodes, edges };
}
const browser = await chromium.launch();
try {
  console.log(
    JSON.stringify({
      seed,
      browser: browser.version(),
      cpu: os.cpus()[0].model,
      arch: os.arch(),
      memoryGiB: Math.round(os.totalmem() / 2 ** 30),
      os: os.version(),
      viewport: [1440, 1024],
      density,
    }),
  );
  for (const [count, width, topology] of [
    [120, 8, "layers"],
    [200, 8, "layers"],
    [500, 8, "layers"],
    [1000, 8, "layers"],
    [10, 100, "layers"],
    [8, 200, "layers"],
    [12, 0, "chain"],
    [32, 0, "chain"],
    [66, 0, "fan"],
    [12, 8, "cycle"],
  ]) {
    const graph = fixture(count, width, topology);
    const page = await browser.newPage({ viewport: { width: 1440, height: 1024 } });
    await page.goto(new URL("/examples/vanilla/", origin).href, { waitUntil: "networkidle" });
    await page.evaluate(() => customElements.whenDefined("lineage-viewer"));
    const cdp = await page.context().newCDPSession(page);
    const metrics = await page.evaluate(
      async ({ graph, density, topology }) => {
        const { normalizeLineageGraphData } = await import("/src/graph/index.ts");
        const { layoutLineageGraph } = await import("/src/layout/index.ts");
        const { measureNodeHeight, nodeHeaderHeight, fieldRowHeight } =
          await import("/src/render/node-metrics.ts");
        const viewer = document.createElement("lineage-viewer");
        viewer.style.cssText = "width:1280px;height:800px";
        document.body.replaceChildren(viewer);
        const clock = () => performance.now();
        const elapsed = (run) => {
          const start = clock();
          run();
          return +(clock() - start).toFixed(2);
        };
        viewer.setOptions({
          fieldDensity: density,
          semanticZoom: density !== "all",
          highlightMode: "downstream",
        });
        let g;
        const normalizeMs = elapsed(() => {
          g = normalizeLineageGraphData(graph).graph;
        });
        let display;
        if (density !== "all") {
          const { projectFields } = await import("/src/view/field-density.ts");
          const { calculateInteractionState } =
            await import("/src/interactions/highlight-state.ts");
          display = projectFields(
            g,
            density,
            new Map(),
            calculateInteractionState(g, null, "downstream"),
            null,
          );
        }
        const nodeHeightById = new Map(
          g.nodes.map((n) => {
            const p = display?.get(n.id);
            return [
              n.id,
              p
                ? Math.max(
                    72,
                    nodeHeaderHeight(p.node) + (1 + p.node.fields.length) * fieldRowHeight,
                  )
                : measureNodeHeight(n, 72),
            ];
          }),
        );
        const layoutMs = elapsed(() =>
          layoutLineageGraph(g, { ...viewer.options, nodeHeightById }),
        );
        const start = clock();
        const renderMs = elapsed(() => viewer.setData(graph));
        const frame = () => new Promise((r) => requestAnimationFrame(r));
        await frame();
        await frame();
        const twoFramesMs = +(clock() - start).toFixed(2);
        const root = viewer.shadowRoot;
        const fields = root.querySelectorAll(".field-row").length;
        const dom = root.querySelectorAll("*").length;
        const renderedEdges = root.querySelectorAll(".edge").length;
        if (renderedEdges !== graph.edges.length) throw new Error("Fixture lost a relationship");
        const searchMs = elapsed(() => viewer.search("metric_7"));
        viewer.clearSearch();
        const selectMs = elapsed(() => viewer.selectNode("n0"));
        const viewportMs =
          elapsed(() => {
            for (let i = 0; i < 20; i++) {
              viewer.zoomBy(i % 2 ? 1.1 : 1 / 1.1);
              viewer.focusNode("n" + (i % graph.nodes.length));
            }
          }) / 20;
        const intervals = [];
        let previous = await frame();
        for (let i = 0; i < 20; i++) {
          viewer.zoomBy(i % 2 ? 1.025 : 1 / 1.025);
          viewer.focusNode("n" + (i % graph.nodes.length));
          const next = await frame();
          intervals.push(next - previous);
          previous = next;
        }
        const viewportP95FrameMs = +intervals.sort((a, b) => a - b)[18].toFixed(2);
        const toggleMs =
          viewer.setNodeFieldDensity && graph.nodes[0].fields.length
            ? elapsed(() => {
                viewer.setNodeFieldDensity("n0", "all");
                viewer.setNodeFieldDensity("n0", "collapsed");
              })
            : null;
        viewer.setNodeFieldDensity?.("n0", null);
        let rafMs = null,
          animationMs = null;
        if (["chain", "cycle", "fan"].includes(topology)) {
          let cost = 0;
          const raf = window.requestAnimationFrame.bind(window);
          window.requestAnimationFrame = (cb) =>
            raf((t) => {
              const start = clock();
              cb(t);
              cost += clock() - start;
            });
          const start = clock();
          viewer.setOptions({ flowAnimation: "selection", flowAnimationStyle: "flight" });
          const active = () => root.querySelector(".flow-flier");
          const played = !!active();
          while (active()) await new Promise((r) => raf(r));
          animationMs = played ? Math.round(clock() - start) : 0;
          rafMs = +cost.toFixed(2);
          window.requestAnimationFrame = raf;
        }
        return {
          fields,
          dom,
          renderedEdges,
          normalizeMs,
          layoutMs,
          renderMs,
          twoFramesMs,
          searchMs,
          selectMs,
          toggleMs,
          viewportMs,
          viewportP95FrameMs,
          rafMs,
          animationMs,
        };
      },
      { graph, density, topology },
    );
    const counters = async () => {
      await cdp.send("HeapProfiler.collectGarbage");
      return cdp.send("Memory.getDOMCounters");
    };
    const before = await counters();
    await page.evaluate((g) => {
      const v = document.querySelector("lineage-viewer");
      for (let i = 0; i < 4; i++) {
        v.setData(null);
        v.setData(g);
      }
    }, graph);
    const switches = await counters();
    await page.evaluate(() => {
      const v = document.querySelector("lineage-viewer");
      v.destroy();
      v.remove();
    });
    const after = await counters();
    console.log(
      JSON.stringify({
        count,
        width,
        topology,
        edges: graph.edges.length,
        ...metrics,
        gcBefore: before,
        gcAfterSwitches: switches,
        gcAfterDestroy: after,
      }),
    );
    await page.close();
  }
} finally {
  await browser.close();
}
