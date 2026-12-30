/* global document, requestAnimationFrame */
import { readFile, readdir } from "node:fs/promises";
import os from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";

// Usage: node scripts/benchmark-10k.mjs [dist-directory] [runs]
// Use the same script against two builds. Each sample starts in a fresh browser context.
const dist = resolve(process.argv[2] ?? "dist");
const runs = Number(process.argv[3] ?? 1);
if (!Number.isInteger(runs) || runs < 1 || runs > 10) throw new Error("Expected 1–10 runs.");
const files = new Map();
for (const name of await readdir(dist)) {
  if (name.endsWith(".js")) files.set("/" + name, await readFile(join(dist, name)));
}
if (!files.has("/lineage-viewer.js"))
  throw new Error("Build lineage-viewer before benchmarking it.");

async function measure() {
  const { defineLineageViewer } = await import("/lineage-viewer.js");
  defineLineageViewer();
  const viewer = document.createElement("lineage-viewer");
  viewer.style.cssText = "display:block;width:100vw;height:100vh";
  viewer.setOptions({
    viewMode: "column",
    fieldDensity: "all",
    semanticZoom: true,
    highlightMode: "upstream",
    directedTrace: true,
    flowAnimation: "off",
    showEdgeLabels: false,
    validationMode: "strict",
  });
  document.body.append(viewer);
  const root = viewer.shadowRoot;
  const rows = 1000;
  const layers = 10;
  const key = (n) => String(n).padStart(5, "0");
  const nodes = Array.from({ length: layers * rows }, (_, i) => ({
    id: "table_" + key(i),
    label: "Warehouse " + key(i),
    type: "table",
    layer: "L" + (1 + Math.floor(i / rows)),
    fields: [{ id: "metric_" + key(i), dataType: "decimal" }],
  }));
  const edges = [];
  function link(a, b) {
    edges.push({
      source: nodes[a].id,
      sourceField: nodes[a].fields[0].id,
      target: nodes[b].id,
      targetField: nodes[b].fields[0].id,
    });
  }
  // Rotate the extra links across rows so the ten layers form one connected graph.
  for (let i = rows; i < nodes.length; i++) {
    link(i - rows, i);
    const neighbor = i % rows === rows - 1 ? -1 : 1;
    if (i % 5 === Math.floor(i / rows) % 5) link(i - rows + neighbor, i);
  }
  const frame = () => new Promise((done) => requestAnimationFrame(done));
  const elapsed = (start) => +(performance.now() - start).toFixed(2);
  const mounted = () => ({
    elements: root.querySelectorAll("*").length,
    nodes: root.querySelectorAll(".node").length,
    edges: root.querySelectorAll(".edge").length,
    fields: root.querySelectorAll(".field-row").length,
    scale: viewer.getViewportTransform().scale,
  });
  await frame();
  await frame();
  const start = performance.now();
  viewer.setData({ nodes, edges });
  const setDataMs = elapsed(start);
  await frame();
  await frame();
  const firstTwoFramesMs = elapsed(start);
  const overview = mounted();
  const scene = viewer.getSceneOverview();
  if (scene?.nodes.length !== nodes.length || viewer.data.edges.length !== edges.length)
    throw new Error("Graph was truncated.");
  const byId = new Map(scene.nodes.map((node) => [node.id, node]));
  if (new Set(scene.nodes.map((node) => node.x)).size !== layers)
    throw new Error("Unexpected layer count.");
  const index = nodes.length - rows / 2;
  const target = nodes[index];
  await frame();
  const searchStart = performance.now();
  const hits = viewer.search(target.fields[0].id);
  const searchMs = elapsed(searchStart);
  if (hits.length !== 1 || hits[0].kind !== "field" || hits[0].nodeId !== target.id)
    throw new Error("Could not find the last-layer field.");
  viewer.clearSearch();
  viewer.selectField(hits[0].nodeId, hits[0].fieldId);
  viewer.focusField(hits[0].nodeId, hits[0].fieldId);
  await frame();
  await frame();
  const searchToFocusMs = elapsed(searchStart);
  const focused = mounted();
  const field = root.querySelector(".field-row[data-selected] foreignObject");
  const bounds = field?.getBoundingClientRect();
  const canvas = viewer.getBoundingClientRect();
  if (
    viewer.selectedField?.fieldId !== target.fields[0].id ||
    !bounds ||
    !bounds.width ||
    !bounds.height ||
    Math.abs(bounds.x + bounds.width / 2 - canvas.x - canvas.width / 2) > 2 ||
    Math.abs(bounds.y + bounds.height / 2 - canvas.y - canvas.height / 2) > 2 ||
    focused.scale < 1
  )
    throw new Error("Focused field was not rendered at readable scale in the viewport center.");

  const intervals = [];
  const steps = 30;
  await frame();
  let previous = performance.now();
  for (let i = 1; i <= steps; i++) {
    const node = byId.get(nodes[index + i].id);
    viewer.centerViewport(node.x + node.width / 2, node.y + node.height / 2);
    await frame();
    const now = performance.now();
    intervals.push(now - previous);
    previous = now;
  }
  await frame();
  const last = root.querySelector('[data-node-id="' + nodes[index + steps].id + '"] .node-surface');
  const box = last?.getBoundingClientRect();
  if (!box || Math.abs(box.y + box.height / 2 - canvas.y - canvas.height / 2) > 2)
    throw new Error("Pan destination was not rendered.");
  intervals.sort((a, b) => a - b);
  const percentile = (p) => +intervals[Math.ceil(p * steps) - 1].toFixed(2);
  return {
    nodes: nodes.length,
    edges: edges.length,
    layers,
    setDataMs,
    firstTwoFramesMs,
    overview,
    searchMs,
    searchToFocusMs,
    focused,
    panSteps: steps,
    panMedianFrameMs: percentile(0.5),
    panP95FrameMs: percentile(0.95),
    afterPan: mounted(),
  };
}

const browser = await chromium.launch();
const viewport = { width: 1440, height: 900 };
try {
  console.log(
    JSON.stringify({ dist, browser: browser.version(), cpu: os.cpus()[0].model, viewport, runs }),
  );
  for (let run = 1; run <= runs; run++) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    // Intercept the document and all module requests. No HTTP server or public network is needed.
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== "http://127.0.0.1") return route.abort();
      if (url.pathname === "/")
        return route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><body style="margin:0">',
        });
      const body = files.get(url.pathname);
      return body ? route.fulfill({ contentType: "application/javascript", body }) : route.abort();
    });
    await page.goto("http://127.0.0.1/");
    console.log(JSON.stringify({ run, ...(await page.evaluate(measure)) }));
    await page.close();
  }
} finally {
  await browser.close();
}
