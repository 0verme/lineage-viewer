// @vitest-environment jsdom
import { expect, test } from "vitest";
import { largeWarehouse } from "../../site/src/warehouse-fixtures.js";
import { layerOverview, summarizeLayers } from "../../site/src/workbench-layers.js";
import { setLanguage } from "../../site/src/i18n.js";

test("counts asset pairs once, keeps layer order and retains unassigned assets", () => {
  const graph = largeWarehouse();
  graph.nodes.reverse();
  graph.nodes.push({ id: "orphan", label: "Orphan" });
  const layers = summarizeLayers(graph);
  expect(layers.map((l) => l.name)).toEqual([
    "L1",
    "L2",
    "L3",
    "L4",
    "L5",
    "L6",
    "L7",
    "L8",
    "L9",
    "L10",
    null,
  ]);
  expect(layers[0]!.assets).toHaveLength(24);
  expect(layers[0]!.fields).toBe(200);
  expect(layers[1]!.fields).toBe(5);
  expect(layers[0]!.outgoing.get("L2")).toBe(40);
  expect(layers[1]!.incoming.get("L1")).toBe(40);
  expect(layers.at(-1)!.assets[0]!.id).toBe("orphan");
});

test("assigns longest-path ranks to cycles, isolated assets and joins without named layers", () => {
  const nodes = [..."fedcbax"].map((id) => ({ id, label: id }));
  const edges = ["ab", "bc", "cb", "cd", "ae", "de", "ef", "ff"].map((e) => ({
    source: e[0]!,
    target: e[1]!,
  }));
  for (const order of [nodes, [...nodes].reverse()]) {
    const result = summarizeLayers({ nodes: order, edges });
    expect(
      result.map((layer) =>
        layer.assets
          .map((a) => a.id)
          .sort()
          .join(""),
      ),
    ).toEqual(["ax", "bc", "d", "e", "f"]);
  }
});

test("layer search jumps by asset id, tracks selection and resets on a small graph", () => {
  setLanguage("en");
  const jumps: string[] = [];
  const layers = layerOverview((id) => jumps.push(id));
  const graph = largeWarehouse();
  layers.load(graph);
  const buttons = layers.root.querySelectorAll<HTMLButtonElement>(".wb-layer-strip button");
  buttons[1]!.click();
  const search = layers.root.querySelector("input")!;
  search.value = "model_025";
  search.dispatchEvent(new Event("input"));
  expect(layers.root.querySelectorAll(".wb-layer-results button")).toHaveLength(1);
  search.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(jumps).toEqual(["model_025"]);
  layers.update("model_025");
  expect(buttons[1]!.getAttribute("aria-current")).toBe("true");
  expect(layers.root.querySelector(".wb-layer-panel")!.hasAttribute("hidden")).toBe(true);
  layers.update(null);
  expect(buttons[1]!.hasAttribute("aria-current")).toBe(false);
  layers.load({ nodes: [], edges: [] });
  expect(layers.root.hidden).toBe(true);
  expect(layers.root.querySelectorAll(".wb-layer-strip button")).toHaveLength(0);
});
