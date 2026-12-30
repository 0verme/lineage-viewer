// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { normalizeLineageGraphData } from "../../../src/graph/normalize.js";
import {
  defaultLineageViewerOptions as defaults,
  resolveOptions,
} from "../../../src/public-api/options.js";
import { applyAppearance } from "../../../src/render/appearance.js";
import { createLayeredRenderScene } from "../../../src/render/create-render-scene.js";
import { drawDistantScene } from "../../../src/render/distant-scene.js";
import { createSvgElement } from "../../../src/render/svg-dom.js";

function geometry() {
  const graph = normalizeLineageGraphData({
    nodes: ["a", "b"].map((id) => ({
      id,
      label: id,
      fields: [{ id: "x" }, { id: "y" }],
      metadata: { kind: "table" },
    })),
    edges: [
      {
        id: "sum",
        source: "a",
        target: "b",
        sourceField: "y",
        targetField: "y",
        metadata: { tag: "daily" },
      },
    ],
  }).graph!;
  return createLayeredRenderScene(graph, defaults);
}

describe("appearance callbacks", () => {
  it("keeps defaults for old hosts and accepts explicit reset patches", () => {
    const options = resolveOptions(defaults, {
      nodeAlignment: "center",
      portStyle: "circle",
      nodeRenderer: () => ({ badge: "A" }),
      edgeStyle: () => ({ dashed: true }),
    });
    expect(
      resolveOptions(options, {
        nodeAlignment: "end",
        portStyle: "svg",
        nodeRenderer: "<svg>",
        edgeStyle: 1,
      }),
    ).toEqual(options);
    expect(
      resolveOptions(options, {
        nodeAlignment: "start",
        portStyle: "none",
        nodeRenderer: null,
        edgeStyle: null,
      }),
    ).toEqual(defaults);
    const scene = geometry();
    expect(applyAppearance(scene, defaults)).toBe(scene);
  });
  it("uses independent host descriptions, without leaking internal keys or mutating cached geometry", () => {
    const scene = geometry();
    const seen: unknown[] = [];
    const style = { color: "#586ed5", width: 1.4 };
    const themed = applyAppearance(scene, {
      ...defaults,
      nodeRenderer: (node) => {
        if (node.id !== "a") return;
        node.fields?.pop();
        if (node.metadata) node.metadata["kind"] = "job";
        throw new Error("formatter");
      },
      edgeStyle: (edge) => {
        seen.push(Object.keys(edge).sort());
        if (edge.metadata) edge.metadata["tag"] = "test";
        return style;
      },
    });
    style.color = "#000";
    expect(seen).toEqual([["id", "metadata", "source", "sourceField", "target", "targetField"]]);
    expect(themed.nodes[0]?.node.fields?.map((f) => f.id)).toEqual(["x", "y"]);
    expect(scene.nodes[0]?.node.metadata?.["kind"]).toBe("table");
    expect(scene.edges[0]?.edge.metadata?.["tag"]).toBe("daily");
    expect(themed.edges[0]?.appearance).toEqual({ color: "#586ed5", width: 1.4 });
    expect(scene.edges[0]?.appearance).toBeUndefined();
  });
  it("only accepts known icons, bounded widths, hex paint and plain text", () => {
    const scene = geometry();
    const options = resolveOptions(defaults, {
      nodeRenderer: () => ({
        icon: "__proto__",
        accent: "url(https://example.invalid/)",
        context: "<script>",
        emphasized: "false",
      }),
      edgeStyle: () => ({ color: "url(#user)", width: Infinity, dashed: 1 }),
    });
    const result = applyAppearance(scene, options);
    expect(result.nodes[0]?.appearance).toEqual({ context: "<script>" });
    expect(result.edges[0]?.appearance).toBeUndefined();
    expect(
      applyAppearance(scene, {
        ...defaults,
        edgeStyle: () => {
          throw new Error("invalid");
        },
      }).edges[0],
    ).toBe(scene.edges[0]);
  });
  it("keeps overview style groups bounded for large palettes without dropping paths", () => {
    const scene = geometry();
    const group = createSvgElement("g");
    const edges = Array.from({ length: 1000 }, (_, i) => ({
      ...scene.edges[0]!,
      key: String(i),
      appearance: { color: "#" + i.toString(16).padStart(6, "0"), dashed: true },
    }));
    drawDistantScene(group, [], edges, null, null);
    expect(group.querySelectorAll("[stroke-dasharray]")).toHaveLength(32);
    expect(group.childElementCount).toBeLessThan(40);
    expect(
      [...group.children]
        .map((el) => el.getAttribute("d"))
        .join(" ")
        .match(/M/g),
    ).toHaveLength(1000);
  });
});
