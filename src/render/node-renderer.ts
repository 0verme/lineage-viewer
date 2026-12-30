import type { RenderNode } from "./types.js";
import { assetPresentation, metadataString } from "./asset-icon.js";
import { FieldRenderer } from "./field-renderer.js";
import { nodeHeaderHeight } from "./node-metrics.js";
import { createSvgElement, textBox } from "./svg-dom.js";

const statusMarks = {
  success: "m3 8 3.2 3.3L13 4.8",
  warning: "m8 2 6.2 11H1.8z M8 6v3 M8 11v.1",
  error: "M4 4l8 8 M12 4l-8 8",
  muted: "M3 8h10",
};

export class NodeRenderer {
  private readonly fieldRenderer = new FieldRenderer();

  render(item: RenderNode): SVGGElement {
    const { node, width, height, appearance } = item;
    const group = createSvgElement("g");
    group.setAttribute("class", "node");
    group.setAttribute("part", "node");
    if (appearance?.accent) group.style.setProperty("--node-accent", appearance.accent);
    group.setAttribute("transform", `translate(${item.x} ${item.y})`);
    group.setAttribute("data-node-id", item.id);
    if (item.rank !== undefined) group.setAttribute("data-node-layer", String(item.rank));
    if (node.type) group.setAttribute("data-node-type", node.type);
    if (node.status) group.setAttribute("data-node-status", node.status);

    const surface = createSvgElement("rect");
    surface.setAttribute("class", "node-surface");
    surface.setAttribute("part", "node-surface");
    surface.setAttribute("width", String(width));
    surface.setAttribute("height", String(height));
    if (appearance?.emphasized) {
      group.setAttribute("data-emphasized", "");
      const halo = surface.cloneNode() as SVGRectElement;
      halo.setAttribute("class", "node-emphasis");
      halo.setAttribute("part", "node-emphasis");
      halo.setAttribute("aria-hidden", "true");
      group.append(halo);
    }
    const { name, glyph } = assetPresentation(node, appearance?.icon);
    const context =
      appearance?.context ??
      [...new Set([name, metadataString(node, "schema"), node.layer].filter(Boolean))].join(" · ");
    const fullTitle = [
      metadataString(node, "fullLabel") ?? node.label,
      metadataString(node, "fullSubtitle") ?? node.subtitle,
      context,
      appearance?.badge,
      node.status !== "default" ? node.status : undefined,
    ]
      .filter(Boolean)
      .join("\n");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", fullTitle);
    const headerHeight =
      node.fields?.length || item.totalFields !== undefined ? nodeHeaderHeight(node) : height;
    const header = textBox(0, width, headerHeight);
    const copy = document.createElement("div");
    const hasContext = Boolean(context || appearance?.badge);
    const topLine = appearance !== undefined && hasContext;
    // A field header is fixed to its row geometry. Only roomy table cards get
    // the larger icon tile and extra space between the context and title.
    const roomy = topLine && headerHeight >= 80;
    copy.className = hasContext ? "node-heading" : "node-heading inline-icon";
    copy.title = fullTitle;
    if (topLine) {
      const row = document.createElement("div");
      row.className = "node-topline";
      if (roomy) row.classList.add("roomy");
      row.append(textLine("node-context", context));
      if (appearance.badge) row.append(textLine("node-badge", appearance.badge));
      copy.append(row);
    } else if (context) copy.dataset["context"] = context;
    copy.append(textLine("node-title", node.label));
    if (node.subtitle) copy.append(textLine("node-subtitle", node.subtitle));
    header.append(copy);
    group.append(surface, header);

    // Keep glyphs centered on their text line even for a custom minimum height.
    const rowHeight = roomy ? 23 : 16;
    const topHeight = hasContext ? rowHeight + (roomy ? 6 : 0) : 0;
    const contentHeight = topHeight + 20 + (node.subtitle ? 16 : 0);
    const iconY = (headerHeight - contentHeight) / 2 + (hasContext ? (rowHeight - 14) / 2 : 3);
    if (width >= 36 && iconY >= 0) {
      let iconX = 12;
      if (appearance) {
        const tile = createSvgElement("rect");
        const size = roomy ? 23 : 18;
        iconX += (size - 14) / 2;
        tile.setAttribute("class", "node-icon-background");
        tile.setAttribute("part", "node-icon-background");
        tile.setAttribute("aria-hidden", "true");
        tile.setAttribute("x", "12");
        tile.setAttribute("y", String(iconY + 7 - size / 2));
        tile.setAttribute("width", String(size));
        tile.setAttribute("height", String(size));
        group.append(tile);
      }
      group.append(mark("asset-icon", glyph, iconX, iconY));
      if (node.status && node.status !== "default") {
        const disc = createSvgElement("circle");
        disc.setAttribute("class", "status-disc");
        disc.setAttribute("cx", String(width - 19));
        disc.setAttribute("cy", String(iconY + 7));
        disc.setAttribute("r", "8");
        group.append(disc, mark("status-mark", statusMarks[node.status], width - 26, iconY));
      }
    }
    this.fieldRenderer.render(group, item);
    if (item.totalFields !== undefined) {
      const shown = node.fields?.length ?? 0;
      const box = textBox(height - 28, width, 28);
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "density-toggle";
      const zh = group.ownerDocument.documentElement.lang.startsWith("zh");
      const hidden = item.totalFields - shown;
      toggle.textContent = zh
        ? `${shown}/${item.totalFields} 个字段 · 隐藏 ${hidden}`
        : `${shown}/${item.totalFields} fields · ${hidden} hidden`;
      toggle.title = zh
        ? "展开或折叠字段，共用端口连接隐藏字段"
        : "Expand or collapse fields. Shared ports connect hidden fields.";
      box.append(toggle);
      group.append(box);
      if (hidden)
        for (const x of [0, width]) {
          const port = createSvgElement("rect");
          port.setAttribute("class", "aggregate-port");
          port.setAttribute("x", String(x - 3));
          port.setAttribute("y", String(height - 17));
          port.setAttribute("width", "6");
          port.setAttribute("height", "6");
          group.append(port);
        }
    }
    for (const { x, y } of item.ports ?? []) {
      const port = createSvgElement("circle");
      port.setAttribute("class", "node-port");
      port.setAttribute("part", "node-port");
      port.setAttribute("aria-hidden", "true");
      port.setAttribute("cx", String(x));
      port.setAttribute("cy", String(y));
      port.setAttribute("r", "3.2");
      group.append(port);
    }
    return group;
  }
}

function textLine(className: string, value: string): HTMLDivElement {
  const line = document.createElement("div");
  line.className = className;
  line.setAttribute("part", className);
  line.textContent = value;
  return line;
}

function mark(className: string, path: string, x: number, y: number): SVGPathElement {
  const icon = createSvgElement("path");
  icon.setAttribute("class", className);
  if (className === "asset-icon") icon.setAttribute("part", "node-icon");
  icon.setAttribute("d", path);
  icon.setAttribute("transform", `translate(${x} ${y}) scale(.875)`);
  icon.setAttribute("aria-hidden", "true");
  return icon;
}
