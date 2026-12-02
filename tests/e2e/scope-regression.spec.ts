import { expect, test, type Page, type Locator } from "@playwright/test";
import type {
  FlowStatus,
  LineageGraphData,
  LineageSelectionChangeEventDetail,
  LineageViewerElement,
} from "../../src/index.js";

const graph: LineageGraphData = {
  nodes: ["A", "B", "C", "D"].map((id) => ({
    id,
    label: id,
    fields: [{ id: id + "1" }, { id: id + "2" }],
  })),
  edges: [
    { source: "A", target: "B", sourceField: "A1", targetField: "B1" },
    { source: "C", target: "D", sourceField: "C1", targetField: "D1" },
  ],
};
const scope = { nodeId: "C", direction: "downstream" as const, depth: 1 };

async function standalone(page: Page) {
  await page.goto("/tests/e2e/fixtures/edge-events.html?mode=mixed");
  const host = page.locator("lineage-viewer");
  await host.evaluate(async (v: LineageViewerElement, data) => {
    v.style.cssText = "width:700px;height:400px";
    v.setData(data);
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    );
  }, graph);
  return host;
}

async function expectCentered(host: Locator, selector: string) {
  const offset = await host.evaluate((v: LineageViewerElement, selector) => {
    const canvas = v.shadowRoot!.querySelector("svg")!.getBoundingClientRect();
    const target = v.shadowRoot!.querySelector(selector)!.getBoundingClientRect();
    return {
      x: target.x + target.width / 2 - canvas.x - canvas.width / 2,
      y: target.y + target.height / 2 - canvas.y - canvas.height / 2,
    };
  }, selector);
  expect(Math.abs(offset.x)).toBeLessThan(1);
  expect(Math.abs(offset.y)).toBeLessThan(1);
}

test("scope changes reconcile public selection, event details, highlights, flight and camera", async ({
  page,
}) => {
  const host = await standalone(page);
  const events = await host.evaluateHandle((v: LineageViewerElement) => {
    const changes: unknown[] = [];
    v.addEventListener("lineage-selection-change", (e) => {
      const d = (e as CustomEvent<LineageSelectionChangeEventDetail>).detail;
      changes.push({
        previous: d.previousSelectedField ?? d.previousSelectedNodeId,
        node: d.node?.id ?? null,
        field: d.field?.id ?? null,
        gettersAgree:
          v.selectedNodeId === d.selectedNodeId &&
          v.selectedField?.nodeId === d.selectedField?.nodeId &&
          v.selectedField?.fieldId === d.selectedField?.fieldId,
        selection: v.selectedField ?? v.selectedNodeId,
        marks: v.shadowRoot!.querySelectorAll("[data-selected]").length,
        visibleNodes: v.getSceneOverview()!.nodes.length,
      });
    });
    return changes;
  });
  await host.evaluate((v: LineageViewerElement, local) => {
    v.setOptions({
      highlightMode: "downstream",
      flowAnimation: "selection",
      flowAnimationStyle: "flight",
      fieldDensity: "collapsed",
    });
    v.selectNode("A");
    v.setLineageScope(local);
    v.selectNode("missing");
    v.focusField("A", "missing");
  }, scope);
  await expect(host.locator(".node")).toHaveCount(2);
  await expect(host.locator("[data-selected],.edge[data-highlighted],.flow-flier")).toHaveCount(0);
  await host.evaluate((v: LineageViewerElement) => v.selectNode("A"));
  await expect(host.locator(".node[data-selected]")).toHaveAttribute("data-node-id", "A");
  await expect(host.locator(".edge[data-highlighted]")).toHaveAttribute("data-edge-source", "A");
  await expectCentered(host, '[data-node-id="A"] .node-surface');
  await expect(host.locator(".flow-flier")).toHaveCount(1);

  const search = await host.evaluate((v: LineageViewerElement, local) => {
    v.setLineageScope(local);
    const hits = v.search("A1");
    return { hits, scope: v.getLineageScope(), selected: v.selectedField };
  }, scope);
  expect(search).toMatchObject({
    hits: [{ kind: "field", nodeId: "A", fieldId: "A1" }],
    scope,
    selected: null,
  });
  await host.evaluate((v: LineageViewerElement) => v.selectField("A", "A1"));
  await expect(host.locator(".field-row[data-selected]")).toHaveAttribute("data-field-id", "A1");
  await expectCentered(host, '.field-row[data-field-id="A1"] foreignObject');
  await expect(host.locator(".edge[data-highlighted]")).toHaveAttribute(
    "data-edge-source-field",
    "A1",
  );
  await expect(host.locator(".flow-flier")).toHaveCount(1);
  const nodeA = {
    previous: null,
    node: "A",
    field: null,
    gettersAgree: true,
    selection: "A",
    marks: 1,
    visibleNodes: 4,
  };
  const cleared = {
    previous: "A",
    node: null,
    field: null,
    gettersAgree: true,
    selection: null,
    marks: 0,
    visibleNodes: 2,
  };
  expect(await events.jsonValue()).toEqual([
    nodeA,
    cleared,
    nodeA,
    cleared,
    { ...nodeA, field: "A1", selection: { nodeId: "A", fieldId: "A1" } },
  ]);
});

test("focus opens the owning scene without selecting, and field navigation respects each view", async ({
  page,
}) => {
  const host = await standalone(page);
  await host.evaluate((v: LineageViewerElement, local) => {
    v.selectNode("C");
    v.setLineageScope(local);
    v.focusNode("B");
  }, scope);
  await expectCentered(host, '[data-node-id="B"] .node-surface');
  await expect(host.locator(".node[data-selected]")).toHaveAttribute("data-node-id", "C");
  for (const mode of ["table", "column", "mixed"] as const) {
    const snapshot = await host.evaluate(
      (v: LineageViewerElement, { mode, local }) => {
        v.selectNode("C");
        v.setOptions({ viewMode: mode, fieldDensity: "collapsed" });
        v.setLineageScope(local);
        if (mode === "table") v.selectField("A", "A2");
        const before = { scope: v.getLineageScope(), selected: v.selectedNodeId };
        v.focusField("A", "A2");
        return {
          before,
          scope: v.getLineageScope(),
          selected: v.selectedNodeId,
          field: v.selectedField,
        };
      },
      { mode, local: scope },
    );
    expect(snapshot).toEqual({
      before: { scope, selected: "C" },
      scope: null,
      selected: "C",
      field: null,
    });
    await expectCentered(
      host,
      mode === "table"
        ? '[data-node-id="A"] .node-surface'
        : '.field-row[data-field-id="A2"] foreignObject',
    );
    if (mode !== "table") {
      await host.evaluate((v: LineageViewerElement) => v.selectField("A", "A2"));
      await expect(host.locator(".field-row[data-selected]")).toHaveAttribute(
        "data-field-id",
        "A2",
      );
    }
  }
  const projection = await host.evaluate((v: LineageViewerElement, local) => {
    v.setOptions({ viewMode: "table" });
    const cleared = v.selectedField === null && v.selectedNodeId === null;
    v.setOptions({ viewMode: "mixed", fieldDensity: "all" });
    v.selectField("C", "C2");
    v.setLineageScope({ ...local, fieldId: "C1" });
    const excluded = v.selectedField;
    v.selectField("D", "D1");
    const member = v.getLineageScope();
    v.selectField("C", "C2");
    return { cleared, excluded, member, scope: v.getLineageScope(), field: v.selectedField };
  }, scope);
  expect(projection).toEqual({
    cleared: true,
    excluded: null,
    member: { ...scope, fieldId: "C1" },
    scope: null,
    field: { nodeId: "C", fieldId: "C2" },
  });
});

test("explicit scope exit restores the entry field while searchFields navigates to the new target", async ({
  page,
}) => {
  const host = await standalone(page);
  const snapshot = await host.evaluate((v: LineageViewerElement, local) => {
    v.selectField("A", "A2");
    v.setLineageScope(local);
    v.selectNode("D");
    v.setLineageScope({ ...local, depth: 0 });
    v.setLineageScope(null);
    const original = v.selectedField;
    v.setLineageScope(local);
    v.setOptions({ viewMode: "table" });
    v.setLineageScope(null);
    const unsupported = v.selectedField;
    v.setOptions({ viewMode: "column", fieldDensity: "collapsed" });
    v.selectNode("C");
    v.setLineageScope(local);
    const [hit] = v.searchFields("A2");
    return { original, unsupported, hit, scope: v.getLineageScope(), current: v.selectedNodeId };
  }, scope);
  expect(snapshot).toMatchObject({
    original: { nodeId: "A", fieldId: "A2" },
    unsupported: null,
    hit: { nodeId: "A", fieldId: "A2" },
    scope: null,
    current: "C",
  });
  await expectCentered(host, '.field-row[data-field-id="A2"] foreignObject');
});

test("Workbench search keeps local hits local and reveals an outside field from table view", async ({
  page,
}) => {
  await page.goto("/site/playground.html?lang=en");
  await page.getByLabel("Auto-render").uncheck();
  await page.getByLabel("Lineage JSON editor").fill(JSON.stringify(graph));
  await page.getByRole("button", { name: "Render", exact: true }).click();
  const host = page.locator("lineage-viewer"),
    search = page.getByRole("combobox", { name: "Search assets and fields" });
  await host.evaluate((v: LineageViewerElement) => v.selectNode("C"));
  const analysis = page.getByLabel("Analysis scope");
  await analysis.selectOption("downstream");
  await search.fill("C1");
  await search.press("Enter");
  await expect(analysis).toHaveValue("downstream");
  await expect(host.locator(".node")).toHaveCount(2);
  await page.getByLabel("View mode").selectOption("table");
  await search.fill("A1");
  await expect(analysis).toHaveValue("downstream");
  await search.press("Enter");
  await expect(analysis).toHaveValue("full");
  await expect(page.getByLabel("View mode")).toHaveValue("mixed");
  await expect(host.locator(".node")).toHaveCount(4);
  await expect(host.locator(".field-row[data-selected]")).toHaveAttribute("data-field-id", "A1");
  await expect(page.locator("aside h2")).toContainText("A1");
  await expectCentered(host, '.field-row[data-field-id="A1"] foreignObject');
  await expect(host.locator(".flow-flier")).toHaveCount(0);
});

for (const change of [
  "unchanged",
  "reverted",
  "TB",
  "RL",
  "density",
  "expand",
  "collapse",
  "resize",
  "enter fullscreen",
  "exit fullscreen",
  "fullscreen round trip",
] as const) {
  test("restoring full viewport after " + change, async ({ page }) => {
    const host = await standalone(page);
    if (change === "exit fullscreen") await host.evaluate((v) => v.requestFullscreen());
    const result = await host.evaluate(
      async (v: LineageViewerElement, { change, local }) => {
        if (change === "expand") v.setOptions({ fieldDensity: "collapsed" });
        // Ensure the saved camera is distinguishable from a newly fitted scene.
        v.selectNode("A");
        v.zoomBy(1.8);
        v.focusNode("A");
        const saved = v.getViewportTransform(),
          before = v.getBoundingClientRect().width;
        v.setLineageScope(local);
        v.zoomBy(0.6);
        switch (change) {
          case "reverted":
            v.setOptions({ direction: "TB" });
            v.setOptions({ direction: "LR" });
            break;
          case "RL":
          case "TB":
            v.setOptions({ direction: change });
            break;
          case "density":
            v.setOptions({ fieldDensity: "related" });
            break;
          case "expand":
            v.setNodeFieldDensity("C", "all");
            break;
          case "collapse":
            v.setNodeFieldDensity("C", "collapsed");
            break;
          case "resize":
            v.style.width = "540px";
            break;
          case "enter fullscreen":
            await v.requestFullscreen();
            break;
          case "exit fullscreen":
            await document.exitFullscreen();
            break;
          case "fullscreen round trip":
            await v.requestFullscreen();
            await document.exitFullscreen();
            break;
        }
        const after = v.getBoundingClientRect().width;
        v.setLineageScope(null);
        const restored = v.getViewportTransform(),
          selection = v.selectedNodeId;
        await new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        );
        const settled = v.getViewportTransform();
        v.fitView();
        return {
          saved,
          restored,
          settled,
          fit: v.getViewportTransform(),
          selection,
          before,
          after,
        };
      },
      { change, local: scope },
    );
    expect(result.selection).toBe("A");
    expect(result.settled).toEqual(result.restored);
    if (change === "enter fullscreen" || change === "exit fullscreen")
      expect(result.after).not.toBe(result.before);
    if (["unchanged", "reverted", "fullscreen round trip"].includes(change)) {
      expect(result.restored).toEqual(result.saved);
      expect(result.restored).not.toEqual(result.fit);
    } else {
      expect(result.restored).toEqual(result.fit);
      expect(result.restored).not.toEqual(result.saved);
    }
  });
}

for (const action of ["stop", "replace", "destroy", "replace on stopped"] as const) {
  test("synchronous flow status listener can " + action, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const host = await standalone(page);
    const result = await host.evaluate(async (v: LineageViewerElement, action) => {
      const raf = window.requestAnimationFrame.bind(window),
        cancel = window.cancelAnimationFrame.bind(window);
      const pending = new Set<number>(),
        statuses: FlowStatus[] = [];
      window.requestAnimationFrame = (callback) => {
        const id = raf((t) => {
          pending.delete(id);
          callback(t);
        });
        pending.add(id);
        return id;
      };
      window.cancelAnimationFrame = (id) => {
        pending.delete(id);
        cancel(id);
      };
      v.setOptions({
        highlightMode: "downstream",
        flowAnimation: "selection",
        flowAnimationStyle: "flight",
      });
      v.addEventListener("lineage-flow-status", (e) => {
        const status = (e as CustomEvent<FlowStatus>).detail;
        statuses.push(status);
        if (status !== (action === "replace on stopped" ? "stopped" : "playing")) return;
        if (action === "stop") v.stopFlowAnimation();
        else if (action === "destroy") v.destroy();
        else v.setData({ nodes: [{ id: "X", label: "X" }], edges: [] });
      });
      const observed: FlowStatus[] = [];
      v.addEventListener("lineage-flow-status", (e) =>
        observed.push((e as CustomEvent<FlowStatus>).detail),
      );
      v.selectField("A", "A1");
      if (action === "replace on stopped") v.replayFlowAnimation();
      const active = () =>
        v.shadowRoot!.querySelectorAll(
          ".flow-flier,.flow-particle,[data-flowing],[data-flight-pending]",
        ).length;
      const immediate = [pending.size, active()];
      await new Promise(raf);
      await new Promise(raf);
      return {
        immediate,
        pending: pending.size,
        active: active(),
        statuses,
        observed,
        field: v.selectedField,
        nodes: v.getSceneOverview()?.nodes.map((n) => n.id) ?? [],
        highlighted: v.shadowRoot!.querySelectorAll(".edge[data-highlighted]").length,
      };
    }, action);
    expect(result).toEqual({
      immediate: [0, 0],
      pending: 0,
      active: 0,
      statuses: ["playing", "stopped"],
      observed: ["playing", "stopped"],
      field: action === "stop" ? { nodeId: "A", fieldId: "A1" } : null,
      nodes: action === "stop" ? ["A", "B", "C", "D"] : action === "destroy" ? [] : ["X"],
      highlighted: action === "stop" ? 1 : 0,
    });
    expect(errors).toEqual([]);
  });
}
