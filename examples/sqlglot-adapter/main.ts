import "../../src/define.js";
import type {
  LineageEdge,
  LineageEdgeClickEventDetail,
  LineageGraphData,
  LineageViewerElement,
} from "../../src/index.js";

const viewer = document.querySelector("lineage-viewer") as LineageViewerElement;
const example = document.querySelector<HTMLSelectElement>("[data-example]")!;
const sql = document.querySelector<HTMLElement>("[data-sql]")!;
const roles = document.querySelector<HTMLElement>(".roles")!;
const evidence = document.querySelector<HTMLElement>(".evidence")!;
const status = document.querySelector<HTMLElement>(".status")!;

viewer.options = {
  viewMode: "column",
  highlightMode: "both",
  directedTrace: true,
  validationMode: "strict",
};

function context(edge: LineageEdge) {
  return edge.metadata?.["sqlglot"] as
    | {
        role: string;
        clause?: string;
        via?: { cte: string; field: string; expression: string }[];
      }
    | undefined;
}

function showEvidence(edges: LineageEdge[]) {
  evidence.replaceChildren();
  for (const edge of edges) {
    const source = document.createElement("strong");
    source.textContent = `${edge.source}.${edge.sourceField} → ${edge.target}.${edge.targetField}`;
    const expression = document.createElement("code");
    const info = context(edge);
    const steps =
      info?.via
        ?.filter((step) => step.field)
        .map((step) => `${step.cte}.${step.field} = ${step.expression}`) ?? [];
    const sql = [info?.clause, edge.expression].filter(Boolean).join(" ");
    expression.textContent = [...steps, sql].join(" → ");
    evidence.append(source, expression);
  }
}

function render(graph: LineageGraphData, role = "all") {
  const edges = role === "all" ? graph.edges : graph.edges.filter((e) => context(e)?.role === role);
  for (const button of roles.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset["role"] === role));
  }
  viewer.clearSelection();
  viewer.options = {
    layerGap: roles.hidden || viewer.clientWidth < 540 ? 72 : 176,
    showEdgeLabels: Boolean(roles.hidden) || role !== "all",
  };
  viewer.data = { ...graph, edges };
  showEvidence(role === "all" ? [] : edges);
  if (!roles.hidden && role === "all") {
    evidence.textContent =
      "Solid lines supply values. Dashed lines affect which rows contribute or how they are ordered. Select a role or click a line to see the SQL.";
  }
  status.textContent = `${graph.nodes.length} nodes and ${graph.edges.length} field mappings generated from SQL.`;
  if (role !== "all") status.textContent += ` Showing ${edges.length} for ${role}.`;
}

async function loadExample() {
  example.disabled = true;
  const advanced = example.value === "advanced";
  try {
    const [query, data] = await Promise.all([
      fetch(advanced ? "./advanced.sql" : "./query.sql"),
      fetch(advanced ? "./advanced.json" : "./graph.json"),
    ]);
    if (!query.ok || !data.ok) throw new Error("Missing example files");
    const graph = (await data.json()) as LineageGraphData;
    sql.textContent = (await query.text()).trim();
    const available = new Set(graph.edges.map((edge) => context(edge)?.role));
    roles.replaceChildren();
    for (const role of ["all", ...available]) {
      if (!role) continue;
      const button = document.createElement("button");
      button.dataset["role"] = role;
      button.textContent = role;
      button.addEventListener("click", () => render(graph, role));
      roles.append(button);
    }
    roles.hidden = roles.childElementCount < 2;
    render(graph);
  } catch {
    status.textContent = "Unable to load the SQLGlot demo files.";
    viewer.data = null;
    sql.textContent = "";
    roles.hidden = true;
    evidence.replaceChildren();
  } finally {
    example.disabled = false;
  }
}

viewer.addEventListener("lineage-edge-click", (event) => {
  showEvidence([(event as CustomEvent<LineageEdgeClickEventDetail>).detail.edge]);
});
example.addEventListener("change", () => void loadExample());
if (new URLSearchParams(location.search).get("example") === "advanced") example.value = "advanced";
await loadExample();
