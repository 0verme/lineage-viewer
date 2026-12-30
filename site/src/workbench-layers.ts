import type { LineageGraphData, LineageNode } from "lineage-viewer";
import { element } from "./dom.js";
import { getLanguage, t } from "./i18n.js";
import { button } from "./workbench-controls.js";
import "./workbench-layers.css";
import { layerBatch, layerFolds } from "./workbench-folds.js";

export const overviewThreshold = 80;

export interface Layer {
  name: string | null;
  rank: number;
  assets: LineageNode[];
  fields: number;
  incoming: Map<string | null, number>;
  outgoing: Map<string | null, number>;
}

// Visit strongly connected components in topological order. A cycle shares one
// rank, downstream assets inherit its rank + 1, and isolated assets start at L1.
function ranks(next: Map<string, Set<string>>, prev: Map<string, Set<string>>) {
  const seen = new Set<string>();
  const order: string[] = [];
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const stack = [{ id: start, exit: false }];
    while (stack.length) {
      const { id, exit } = stack.pop()!;
      if (exit) order.push(id);
      else if (!seen.has(id)) {
        seen.add(id);
        stack.push({ id, exit: true });
        for (const to of next.get(id)!) if (!seen.has(to)) stack.push({ id: to, exit: false });
      }
    }
  }
  const result = new Map<string, number>();
  for (const start of order.reverse()) {
    if (!seen.delete(start)) continue;
    const group = [start];
    let rank = 1;
    for (const id of group) {
      for (const from of prev.get(id)!) {
        if (seen.delete(from)) group.push(from);
        else if (result.has(from)) rank = Math.max(rank, result.get(from)! + 1);
      }
    }
    for (const id of group) result.set(id, rank);
  }
  return result;
}

export function summarizeLayers(graph: LineageGraphData) {
  // A table edge and its parallel column mappings describe one asset pair.
  const next = new Map(graph.nodes.map(({ id }) => [id, new Set<string>()]));
  const prev = new Map(graph.nodes.map(({ id }) => [id, new Set<string>()]));
  for (const { source, target } of graph.edges) {
    if (!next.has(source) || !prev.has(target)) continue;
    next.get(source)!.add(target);
    prev.get(target)!.add(source);
  }
  const rank = ranks(next, prev);
  const named = graph.nodes.some((node) => node.layer?.trim());
  const layers = new Map<Layer["name"], Layer>();
  const byNode = new Map<string, Layer>();
  for (const node of graph.nodes) {
    const depth = rank.get(node.id)!;
    const name = named ? node.layer?.trim() || null : "L" + depth;
    let layer = layers.get(name);
    if (!layer) {
      layer = {
        name,
        rank: depth,
        assets: [],
        fields: 0,
        incoming: new Map(),
        outgoing: new Map(),
      };
      layers.set(name, layer);
    }
    layer.rank = Math.min(layer.rank, depth);
    layer.assets.push(node);
    layer.fields += node.fields?.length ?? 0;
    byNode.set(node.id, layer);
  }
  const collator = new Intl.Collator("en", { numeric: true });
  let ordered = Array.from(layers.values()).sort(
    (a, b) =>
      Number(a.name === null) - Number(b.name === null) ||
      a.rank - b.rank ||
      collator.compare(a.name ?? "", b.name ?? ""),
  );
  // A long chain may have a distinct rank per node. Keep the strip bounded
  // and make each contiguous range searchable just like a named layer.
  if (ordered.length > 120) {
    const ranges: Layer[] = [];
    const width = Math.ceil(ordered.length / 60);
    for (let start = 0; start < ordered.length; start += width) {
      const span = ordered.slice(start, start + width);
      const first = span[0]!,
        last = span.at(-1)!;
      const range: Layer = {
        name: first === last ? first.name : (first.name ?? "–") + " … " + (last.name ?? "–"),
        rank: first.rank,
        assets: span.flatMap((layer) => layer.assets),
        fields: span.reduce((sum, layer) => sum + layer.fields, 0),
        incoming: new Map(),
        outgoing: new Map(),
      };
      for (const asset of range.assets) byNode.set(asset.id, range);
      ranges.push(range);
    }
    ordered = ranges;
  }
  for (const [id, targets] of next) {
    const from = byNode.get(id)!;
    for (const target of targets) {
      const to = byNode.get(target)!;
      if (from === to) continue;
      from.outgoing.set(to.name, (from.outgoing.get(to.name) ?? 0) + 1);
      to.incoming.set(from.name, (to.incoming.get(from.name) ?? 0) + 1);
    }
  }
  return ordered;
}

export function layerOverview(
  jump: (nodeId: string) => void,
  project: (shown: string[]) => void = () => {},
) {
  const zh = getLanguage() === "zh-CN";
  const title = zh ? "分层总览" : "Layer overview";
  const display = (name: Layer["name"]) => name ?? (zh ? "未分层" : "Unassigned");
  const assets = (n: number) => (zh ? n + " 个资产" : n + (n === 1 ? " asset" : " assets"));
  const fields = (n: number) => (zh ? n + " 个字段" : n + (n === 1 ? " field" : " fields"));
  const root = element("div");
  root.className = "wb-layers";
  root.hidden = true;
  const bar = element("div");
  bar.className = "wb-layer-bar";
  const strip = element("div");
  strip.className = "wb-layer-strip";
  const panel = element("div");
  panel.className = "wb-layer-panel";
  panel.hidden = true;
  const controls = new Map<string, HTMLButtonElement>();
  let open: HTMLButtonElement | undefined;
  let current: HTMLButtonElement | undefined;
  let folds: ReturnType<typeof layerFolds> | null = null;

  function close() {
    open?.setAttribute("aria-expanded", "false");
    open = undefined;
    panel.hidden = true;
    panel.replaceChildren();
  }
  const toggle = button(title, () => {
    close();
    strip.hidden = !strip.hidden;
    toggle.setAttribute("aria-expanded", String(!strip.hidden));
  });
  toggle.setAttribute("aria-expanded", "true");
  const collapseAll = button(zh ? "全部折叠" : "Collapse all", () => fold(true));
  const expandAll = button(zh ? "全部展开" : "Expand all", () => fold(false));
  const actions = element("div");
  actions.className = "wb-layer-actions";
  actions.append(collapseAll, expandAll);
  bar.append(toggle, strip, actions);
  root.append(bar, panel);
  function sync() {
    if (!folds) return;
    collapseAll.disabled = folds.hidden.size === controls.size;
    expandAll.disabled = !folds.hidden.size;
    for (const layer of folds.summaries.values()) {
      const control = controls.get(layer.assets[0]!.id)!;
      const count = layer.assets.reduce((total, n) => total + Number(folds!.hidden.has(n.id)), 0);
      control.dataset["fold"] = !count
        ? "open"
        : count === layer.assets.length
          ? "closed"
          : "partial";
      control.title =
        display(layer.name) +
        " · " +
        assets(layer.assets.length) +
        " · " +
        fields(layer.fields) +
        " · " +
        count +
        (zh ? " 个已折叠" : " folded");
    }
  }
  function fold(collapse: boolean, layer?: Layer) {
    folds?.setFolded(collapse, layer);
    close();
    sync();
    project(!collapse && layer ? layer.assets.slice(0, layerBatch).map((n) => n.id) : []);
  }
  function more(layer: Layer) {
    if (!folds) return;
    const shown = folds.revealNext(layer);
    close();
    sync();
    project(shown);
  }
  function dismiss() {
    open?.focus({ preventScroll: true });
    close();
  }
  root.onkeydown = (event) => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      dismiss();
    }
  };

  function show(layer: Layer, control: HTMLButtonElement) {
    if (control === open) return close();
    close();
    open = control;
    open.setAttribute("aria-expanded", "true");
    panel.hidden = false;
    const header = element("div");
    const search = element("input");
    search.type = "search";
    search.placeholder = zh ? "在本层搜索资产" : "Search this layer";
    search.setAttribute("aria-label", search.placeholder);
    const links = (neighbors: Layer["outgoing"]) =>
      Array.from(neighbors)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name, count]) => display(name) + " (" + count + ")")
        .join(", ");
    const flow = element(
      "span",
      [links(layer.incoming), display(layer.name), links(layer.outgoing)]
        .filter(Boolean)
        .join(" → "),
    );
    flow.title = zh
      ? "主要上下游层及资产对数量"
      : "Top upstream and downstream layers by asset pairs";
    header.append(
      search,
      flow,
      button(zh ? "关闭分层明细" : "Close layer details", dismiss, "close"),
    );
    const results = element("div");
    results.className = "wb-layer-results";
    panel.append(header);
    const count = layer.assets.filter((n) => folds?.hidden.has(n.id)).length;
    const tools = element("div");
    tools.className = "wb-layer-actions";
    tools.append(
      element(
        "strong",
        display(layer.name) +
          " · " +
          (layer.assets.length - count) +
          " / " +
          assets(layer.assets.length),
      ),
    );
    if (count > layerBatch)
      tools.append(
        button(zh ? "展开下 " + layerBatch + " 个" : "Show next " + layerBatch, () => more(layer)),
      );
    if (count) tools.append(button(zh ? "展开本层" : "Expand layer", () => fold(false, layer)));
    if (count < layer.assets.length)
      tools.append(button(zh ? "折叠本层" : "Collapse layer", () => fold(true, layer)));
    panel.append(tools, results);
    let matches = layer.assets;
    function choose(node: LineageNode) {
      dismiss();
      jump(node.id);
    }
    function page(start: number) {
      results.replaceChildren();
      const size = 48;
      for (const node of matches.slice(start, start + size)) {
        const name = node.label === node.id ? node.label : node.label + " · " + node.id;
        const item = button(name, () => choose(node));
        item.textContent = node.label;
        results.append(item);
      }
      if (!matches.length) results.append(element("span", t("noMatches")));
      if (matches.length > size) {
        const next = start + size < matches.length ? start + size : 0;
        results.append(
          button(
            t("moreResults") +
              " · " +
              (start + 1) +
              "–" +
              Math.min(start + size, matches.length) +
              " / " +
              matches.length,
            () => {
              page(next);
              results.querySelector("button")?.focus();
            },
          ),
        );
      }
      results.scrollTop = 0;
    }
    search.oninput = () => {
      const query = search.value.trim().toLowerCase();
      matches = layer.assets.filter((node) =>
        (node.label + " " + node.id).toLowerCase().includes(query),
      );
      page(0);
    };
    search.onkeydown = (event) => {
      if (event.key === "Enter" && !event.isComposing && matches[0]) {
        event.preventDefault();
        choose(matches[0]);
      }
    };
    page(0);
    search.focus({ preventScroll: true });
  }

  return {
    root,
    get folds() {
      return folds;
    },
    sync,
    more,
    load(graph: LineageGraphData, preserve = false) {
      const previous = preserve ? folds?.hidden : undefined;
      folds = null;
      close();
      controls.clear();
      current = undefined;
      strip.replaceChildren();
      root.hidden = graph.nodes.length < overviewThreshold;
      if (root.hidden) return;
      const layers = summarizeLayers(graph);
      folds = layerFolds(graph, layers, previous);
      layers.forEach((layer, index) => {
        const name = display(layer.name);
        const total = assets(layer.assets.length);
        const count = fields(layer.fields);
        const control = button([name, total, count].join(" · "), () => show(layer, control));
        control.replaceChildren(
          element("strong", name),
          element("small", total),
          element("small", count),
        );
        control.setAttribute("aria-expanded", "false");
        for (const node of layer.assets) controls.set(node.id, control);
        const previous = layers[index - 1];
        if (previous?.outgoing.has(layer.name)) {
          const arrow = element("span", "→");
          arrow.setAttribute("aria-hidden", "true");
          strip.append(arrow);
        }
        strip.append(control);
      });
      strip.scrollLeft = 0;
      sync();
    },
    update(selectedNodeId: string | null) {
      const selected = selectedNodeId === null ? undefined : controls.get(selectedNodeId);
      if (selected === current) return;
      current?.removeAttribute("aria-current");
      current = selected;
      if (!current) return;
      current.setAttribute("aria-current", "true");
      const left = current.offsetLeft,
        right = left + current.offsetWidth;
      if (left < strip.scrollLeft || right > strip.scrollLeft + strip.clientWidth)
        strip.scrollLeft = left - (strip.clientWidth - current.offsetWidth) / 2;
    },
  };
}
