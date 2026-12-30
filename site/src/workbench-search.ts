import type { LineageGraphData, LineageSearchResult, LineageViewerElement } from "lineage-viewer";
import { element } from "./dom.js";
import { t } from "./i18n.js";
import type { Endpoint } from "./workbench-analysis.js";
import { normalizeSearchOptions, searchLineageGraph } from "../../src/search/field-search.js";

let searchId = 0;
export function assetSearch(
  viewer: LineageViewerElement,
  jump: (endpoint: Endpoint) => void,
  foldedGraph: () => LineageGraphData | null,
) {
  const root = element("div");
  root.className = "asset-search";
  const input = element("input");
  input.type = "search";
  input.placeholder = t("assetSearch");
  input.setAttribute("aria-label", input.placeholder);
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  const filter = element("select");
  filter.title = t("dataType");
  filter.setAttribute("aria-label", filter.title);
  const results = element("div");
  results.id = "asset-results-" + ++searchId;
  results.className = "asset-results";
  results.setAttribute("role", "listbox");
  results.setAttribute("aria-label", t("assetSearch"));
  input.setAttribute("aria-controls", results.id);
  root.append(input, filter, results);
  let matches: readonly LineageSearchResult[] = [];
  let active = -1;
  let start = 0;
  const pageSize = 40;
  let nodes = new Map<string, LineageGraphData["nodes"][number]>();
  function close() {
    results.hidden = true;
    active = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function clear() {
    input.value = "";
    filter.value = "";
    viewer.clearSearch();
    matches = [];
    results.replaceChildren();
    close();
  }
  function choose(index: number) {
    const match = matches[index];
    if (!match) return;
    clear();
    jump(match);
  }
  function update() {
    const original = foldedGraph();
    matches = original
      ? searchLineageGraph(
          original,
          normalizeSearchOptions(input.value, { dataType: filter.value }),
        )
      : viewer.search(input.value, { dataType: filter.value });
    close();
    results.replaceChildren();
    if (!input.value.trim() && !filter.value) return;
    results.hidden = false;
    input.setAttribute("aria-expanded", "true");
    start = 0;
    drawPage();
  }
  function drawPage() {
    results.replaceChildren();
    matches.slice(start, start + pageSize).forEach((match, offset) => {
      const i = start + offset;
      const node = nodes.get(match.nodeId);
      const field =
        match.kind === "field" ? node?.fields?.find((f) => f.id === match.fieldId) : undefined;
      const item = element("button");
      item.type = "button";
      item.tabIndex = -1;
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", "false");
      item.id = results.id + "-" + i;
      item.append(
        element("small", t(match.kind === "table" ? "table" : "column")),
        element(
          "b",
          match.kind === "field" ? (field?.label ?? match.fieldId) : (node?.label ?? match.nodeId),
        ),
        element("span", match.kind === "field" ? match.nodeId + "." + match.fieldId : match.nodeId),
      );
      item.onclick = () => choose(i);
      results.append(item);
    });
    if (matches.length > pageSize) {
      const more = element(
        "button",
        t("moreResults") +
          " · " +
          (start + 1) +
          "–" +
          Math.min(start + pageSize, matches.length) +
          " / " +
          matches.length,
      );
      more.type = "button";
      more.onmousedown = (e) => e.preventDefault();
      more.onclick = () => {
        start = start + pageSize < matches.length ? start + pageSize : 0;
        active = -1;
        input.removeAttribute("aria-activedescendant");
        drawPage();
      };
      results.append(more);
    }
    if (!matches.length) results.append(element("p", t("noMatches")));
  }
  input.oninput = update;
  input.onfocus = update;
  filter.onchange = () => {
    input.focus();
    update();
  };
  root.addEventListener("focusout", (e) => {
    if (!root.contains(e.relatedTarget as Node | null)) close();
  });
  root.onkeydown = (e) => {
    if (e.key === "Escape") {
      clear();
      input.focus();
      return;
    }
    if (e.target !== input) return;
    if (e.key === "Enter" && !results.hidden) {
      e.preventDefault();
      choose(active < 0 ? start : active);
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    if (results.hidden) update();
    if (!matches.length) return;
    e.preventDefault();
    results.children[active - start]?.setAttribute("aria-selected", "false");
    active =
      e.key === "ArrowDown"
        ? (active < 0 ? start : active + 1) % matches.length
        : active <= 0
          ? matches.length - 1
          : active - 1;
    if (active < start || active >= start + pageSize) {
      start = Math.floor(active / pageSize) * pageSize;
      drawPage();
    }
    const option = results.children[active - start]!;
    option.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", option.id);
    option.scrollIntoView({ block: "nearest" });
  };
  close();
  return {
    root,
    clear,
    load(graph: LineageGraphData) {
      clear();
      nodes = new Map(graph.nodes.map((n) => [n.id, n]));
      const types = new Set(
        graph.nodes.flatMap((n) =>
          (n.fields ?? []).flatMap((f) => (f.dataType ? [f.dataType] : [])),
        ),
      );
      filter.replaceChildren(
        new Option(t("allTypes"), ""),
        ...Array.from(types)
          .sort()
          .map((type) => new Option(type, type)),
      );
    },
  };
}
