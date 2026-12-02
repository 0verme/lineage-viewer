import type { LineageGraphData, LineageEdge, LineageEdgeClickEventDetail } from "lineage-viewer";
import { element } from "./dom.js";
import { t } from "./i18n.js";
import { button, disclosure } from "./workbench-controls.js";
import { traceDependencies, type Endpoint } from "./workbench-analysis.js";

export function inspect(
  graph: LineageGraphData,
  selected: Endpoint | null,
  relationship: LineageEdgeClickEventDetail | null,
  jump: (end: Endpoint) => void,
) {
  const body = element("div");
  body.className = "inspect-body";
  function property(label: string, value: unknown) {
    if (value == null || value === "") return;
    const row = element("div");
    row.className = "property";
    row.append(
      element("span", label),
      element("strong", typeof value === "string" ? value : JSON.stringify(value)),
    );
    body.append(row);
  }
  function reference(nodeId: string, fieldId?: string) {
    const end: Endpoint = fieldId === undefined ? { nodeId } : { nodeId, fieldId };
    const link = button(fieldId === undefined ? nodeId : nodeId + "." + fieldId, () => jump(end));
    link.className = "reference";
    return link;
  }
  function onOpen(details: HTMLDetailsElement, children: () => Node[]) {
    details.addEventListener(
      "toggle",
      () => {
        if (details.open) details.append(...children());
      },
      { once: true },
    );
    return details;
  }
  function metadata(value?: Record<string, unknown>) {
    if (value && Object.keys(value).length)
      body.append(disclosure(t("metadata"), element("pre", JSON.stringify(value, null, 2))));
  }
  function mapping(edge: LineageEdge, includeAssets = false) {
    for (const [label, node, field] of [
      [t("source"), edge.source, edge.sourceField],
      [t("target"), edge.target, edge.targetField],
    ] as const) {
      body.append(element("small", label));
      if (includeAssets && field !== undefined) body.append(reference(node));
      body.append(reference(node, field));
    }
    property(t("transformType"), edge.transformType);
    if (edge.expression)
      body.append(element("small", t("expression")), element("pre", edge.expression));
  }
  if (relationship) {
    const edge = relationship.edge;
    body.append(
      element("small", t("relation")),
      element("h2", edge.label || relationship.source.label + " → " + relationship.target.label),
    );
    mapping(edge, true);
    property(t("id"), edge.id);
    property(t("type"), edge.type ?? "lineage");
    property(t("evidence"), edge.metadata?.["evidence"]);
    metadata(edge.metadata);
    return body;
  }
  const node = graph.nodes.find((n) => n.id === selected?.nodeId);
  if (!node || !selected) {
    body.append(element("p", t("emptyDetail")));
    return body;
  }
  const field = node.fields?.find((f) => f.id === selected.fieldId);
  body.append(
    element("small", field ? t("selectedField") : t("ownerAsset")),
    element("h2", field ? (field.label ?? field.id) : node.label),
  );
  if (field) {
    body.append(element("small", t("ownerAsset")), reference(node.id));
    property(t("id"), field.id);
    property(t("dataType"), field.dataType);
    property(t("description"), field.description);
    metadata(field.metadata);
  } else {
    property(t("id"), node.id);
    property(t("type"), node.type ?? node.metadata?.["kind"]);
    property(t("schema"), node.metadata?.["schema"]);
    property(t("layer"), node.layer);
    property(t("subtitle"), node.subtitle);
    property(t("description"), node.metadata?.["description"]);
    property(t("assetStatus"), node.status);
    if (node.fields?.length)
      body.append(
        onOpen(disclosure(t("fieldsList") + " · " + node.fields.length), () =>
          node.fields!.map((f) => reference(node.id, f.id)),
        ),
      );
    metadata(node.metadata);
  }
  body.append(
    element("h3", t("pathSummary")),
    element("small", field ? t("loadedFields") : t("loadedTables")),
  );
  for (const upstream of [true, false]) {
    const path = traceDependencies(graph.edges, selected, upstream);
    const direct = path.filter((n) => n.depth === 1).length;
    const group = disclosure(
      (upstream ? t("upstreamTrace") : t("downstreamTrace")) + " · " + path.length,
      element(
        "small",
        t("directLinks") + " " + direct + " · " + t("indirectLinks") + " " + (path.length - direct),
      ),
    );
    body.append(
      onOpen(group, () => path.map(({ endpoint }) => reference(endpoint.nodeId, endpoint.fieldId))),
    );
  }
  if (field) {
    body.append(element("h3", t("transforms")));
    const mappings = graph.edges.filter(
      (e) =>
        (e.source === node.id && e.sourceField === field.id) ||
        (e.target === node.id && e.targetField === field.id),
    );
    if (!mappings.length) body.append(element("p", t("noTransforms")));
    for (const edge of mappings) mapping(edge);
  }
  return body;
}
