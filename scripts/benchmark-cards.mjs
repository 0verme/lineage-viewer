import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

// Pass one or two running hosts that register <lineage-viewer>, e.g.
// node scripts/benchmark-cards.mjs http://localhost:4317/examples/vanilla/ http://localhost:4318/examples/vanilla/
const urls = process.argv.slice(2);
if (urls.length < 1 || urls.length > 2) throw new Error("Pass one or two viewer page URLs.");
const samples = 5;
const viewport = { width: 1440, height: 1024 };
const profiles = [
  ...[50, 200, 500].flatMap((nodes) => [0, 8].map((fields) => ({ nodes, fields }))),
  { nodes: 10, fields: 100 },
];

function makeGraph({ nodes: count, fields: fieldCount }) {
  const nodes = [];
  const edges = [];
  const fields = Array.from({ length: fieldCount }, (_, index) => ({
    id: index === 0 ? "refund_amount" : `reconciled_customer_balance_${index}`,
    dataType: index % 2 === 0 ? "decimal(18,2)" : "timestamp with time zone",
  }));
  for (let index = 0; index < count; index++) {
    const id = `model_${index}`;
    nodes.push({
      id,
      label: `Sales reconciliation ${index}`,
      subtitle: "Daily warehouse rollup",
      type: "table",
      layer: "DWS",
      ...(fieldCount ? { fields } : {}),
    });
    // Each ten-node block has its own root, branches and a join.
    const position = index % 10;
    const parents = position === 0 ? [] : [index - 1];
    if (position === 4 || position === 8) parents.push(index - 3);
    for (const parent of parents) {
      edges.push({
        source: `model_${parent}`,
        target: id,
        ...(fieldCount ? { sourceField: fields[0].id, targetField: fields[0].id } : {}),
      });
    }
  }
  return { nodes, edges };
}

async function measure(browser, url, graph, fieldCount) {
  const page = await browser.newPage({ viewport, reducedMotion: "reduce", deviceScaleFactor: 1 });
  try {
    await page.goto(url);
    await page.evaluate(() => globalThis.customElements.whenDefined("lineage-viewer"));
    const metrics = await page.evaluate(
      async ({ graph, fieldCount }) => {
        const { document } = globalThis;
        const frame = () => new Promise((resolve) => globalThis.requestAnimationFrame(resolve));
        const viewer = document.createElement("lineage-viewer");
        viewer.style.cssText = "width:1280px;height:800px";
        document.body.replaceChildren(viewer);
        viewer.setOptions({
          viewMode: fieldCount ? "column" : "table",
          highlightMode: "downstream",
        });
        await document.fonts.ready;
        await frame();
        const start = performance.now();
        viewer.setData(graph);
        const renderMs = performance.now() - start;
        await frame();
        await frame();
        const twoFramesMs = performance.now() - start;
        const svg = viewer.shadowRoot.querySelector("svg");

        // Measure the synchronous cost of a burst, amortized per operation.
        // Painting is deliberately outside these interaction measures.
        const average = (count, operation) => {
          const start = performance.now();
          for (let index = 0; index < count; index++) operation(index);
          return (performance.now() - start) / count;
        };
        const selectMs = average(20, (index) => {
          const id = graph.nodes[(index * 17) % graph.nodes.length].id;
          if (fieldCount) viewer.selectField(id, "refund_amount");
          else viewer.selectNode(id);
        });
        viewer.clearSelection();
        const searchMs = average(10, (index) => {
          viewer.search(index % 2 ? "reconciliation 1" : "reconciliation 3");
        });
        viewer.clearSearch();
        const viewportMs = average(50, (index) => {
          viewer.zoomBy(index % 2 ? 1.05 : 1 / 1.05);
          viewer.focusNode(graph.nodes[(index * 17) % graph.nodes.length].id);
        });
        return {
          nodes: svg.querySelectorAll(".node").length,
          fields: svg.querySelectorAll(".field-row").length,
          edges: svg.querySelectorAll(".edge").length,
          elements: svg.querySelectorAll("*").length + 1,
          svgElements: svg.getElementsByTagNameNS(svg.namespaceURI, "*").length + 1,
          renderMs,
          twoFramesMs,
          selectMs,
          searchMs,
          viewportMs,
        };
      },
      { graph, fieldCount },
    );
    assert.equal(metrics.nodes, graph.nodes.length);
    assert.equal(metrics.fields, graph.nodes.length * fieldCount);
    assert.equal(metrics.edges, graph.edges.length);
    return metrics;
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch();
try {
  console.log(
    `Chromium ${browser.version()} · ${viewport.width} × ${viewport.height} · median of ${samples} fresh pages (ms)`,
  );
  for (const profile of profiles) {
    const graph = makeGraph(profile);
    const results = urls.map(() => []);
    for (let sample = 0; sample < samples; sample++) {
      const order = [...urls.keys()];
      if (sample % 2) order.reverse();
      for (const index of order) {
        results[index].push(await measure(browser, urls[index], graph, profile.fields));
      }
    }
    for (const [index, runs] of results.entries()) {
      const median = Object.fromEntries(
        Object.keys(runs[0]).map((key) => {
          const sorted = runs.map((run) => run[key]).sort((a, b) => a - b);
          return [key, Number(sorted[Math.floor(samples / 2)].toFixed(3))];
        }),
      );
      console.log(JSON.stringify({ url: urls[index], ...median }));
    }
  }
} finally {
  await browser.close();
}
