// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { glyphs } from "../../../src/render/asset-icon.js";
import { NodeRenderer } from "../../../src/render/node-renderer.js";
import type { RenderNode } from "../../../src/render/types.js";

const renderer = new NodeRenderer();
const item: RenderNode = {
  id: "orders",
  x: 20,
  y: 40,
  width: 190,
  height: 94,
  node: { id: "orders", type: "table", layer: "DWS", label: "订单", subtitle: "orders" },
};

describe("node appearance", () => {
  it("keeps the default card and glyph when no override is set", () => {
    const card = renderer.render(item);
    expect(card.querySelector(".node-heading")?.getAttribute("data-context")).toBe("table · DWS");
    expect(card.querySelector(".asset-icon")?.getAttribute("d")).toBe(glyphs.table);
    expect(
      card.querySelector(".node-topline,.node-icon-background,.node-port,.node-emphasis"),
    ).toBeNull();
  });

  it("keeps an accented inline icon when the context is intentionally hidden", () => {
    const card = renderer.render({ ...item, appearance: { context: "", accent: "#357FDD" } });
    expect(card.querySelector(".inline-icon .node-title")?.textContent).toBe("订单");
    expect(card.querySelector(".node-icon-background")).not.toBeNull();
    expect(card.querySelector(".node-topline,[data-context]")).toBeNull();
  });

  it("retains business status, accessible text, and routed port positions on a themed card", () => {
    const card = renderer.render({
      ...item,
      node: { ...item.node, status: "warning" },
      appearance: {
        icon: "send",
        accent: "#8277fd",
        emphasized: true,
        context: "DWS · 汇总层",
        badge: "当前",
      },
      ports: [
        { x: 0, y: 47 },
        { x: 190, y: 24 },
      ],
    });
    expect(card.getAttribute("aria-label")).toBe("订单\norders\nDWS · 汇总层\n当前\nwarning");
    expect(card.querySelector(".status-mark")).not.toBeNull();
    expect(card.querySelector('[part="node-icon"]')?.getAttribute("d")).toBe(glyphs.send);
    expect(card.style.getPropertyValue("--node-accent")).toBe("#8277fd");
    expect(card.querySelector('[part="node-badge"]')?.textContent).toBe("当前");
    expect(card.querySelector('[part="node-context"]')?.textContent).toBe("DWS · 汇总层");
    expect(card.querySelector('[part="node-emphasis"]')?.getAttribute("width")).toBe("190");
    expect(
      Array.from(card.querySelectorAll('[part="node-port"]'), (el) => [
        el.getAttribute("cx"),
        el.getAttribute("cy"),
      ]),
    ).toEqual([
      ["0", "47"],
      ["190", "24"],
    ]);
  });

  it("keeps custom strings as text and does not move field rows", () => {
    const unsafe = '<img src=x onerror="alert(1)">';
    const card = renderer.render({
      ...item,
      height: 96,
      node: { ...item.node, fields: [{ id: "paid_amount" }] },
      appearance: { context: unsafe, badge: "<script>" },
    });
    expect(card.querySelector(".node-context")?.textContent).toBe(unsafe);
    expect(card.querySelector(".node-badge")?.textContent).toBe("<script>");
    expect(card.querySelector("img,script,.roomy")).toBeNull();
    expect(card.querySelector(".field-separator")?.getAttribute("y1")).toBe("68");
    expect(card.querySelector('[part="field-anchor"]')?.getAttribute("cy")).toBe("82");
  });
});
