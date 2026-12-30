import type { LineageGraphData, LineageEdge, LineageEdgeClickEventDetail } from "lineage-viewer";
import { element } from "./dom.js";
import { t } from "./i18n.js";
import { button, disclosure } from "./workbench-controls.js";
import { traceDependencies, type Endpoint } from "./workbench-analysis.js";
import { rowEvidence, sqlCard, type InspectorContext } from "./workbench-evidence.js";

export function inspect(
  graph: LineageGraphData,
  selected: Endpoint | null,
  relationship: LineageEdgeClickEventDetail | null,
  jump: (end: Endpoint) => void,
  context: InspectorContext,
) {
  const body = element("div");
  body.className = "inspect-body";
  // A single hub can reference thousands of physical inputs. Only create
  // their buttons and evidence cards as the reader requests them.
  function portion<T>(items: readonly T[], render: (item: T) => Node, start = 0): Node[] {
    const end = start + 40;
    const list = items.slice(start, end).map(render);
    if (end < items.length) {
      const more = button(t("moreResults") + " · " + end + " / " + items.length, () => {
        more.replaceWith(...portion(items, render, end));
      });
      list.push(more);
    }
    return list;
  }
  function property(label: string, value: unknown, parent: ParentNode = body) {
    if (value == null || value === "") return;
    const row = element("div");
    row.className = "property";
    row.append(
      element("span", label),
      element("strong", typeof value === "string" ? value : JSON.stringify(value)),
    );
    parent.append(row);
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
      body.append(
        onOpen(disclosure(t("metadata")), () => [element("pre", JSON.stringify(value, null, 2))]),
      );
  }
  function mapping(edge: LineageEdge, includeAssets = false) {
    const result = document.createDocumentFragment();
    for (const [label, node, field] of [
      [t("source"), edge.source, edge.sourceField],
      [t("target"), edge.target, edge.targetField],
    ] as const) {
      result.append(element("small", label));
      if (includeAssets && field !== undefined) result.append(reference(node));
      result.append(reference(node, field));
    }
    property(t("transformType"), edge.transformType, result);
    if (edge.expression)
      result.append(element("small", t("expression")), element("pre", edge.expression));
    return result;
  }
  if (relationship) {
    const edge = relationship.edge;
    const fact = context.sql && sqlCard(edge, reference(edge.source, edge.sourceField));
    if (fact) {
      body.append(
        element("small", t("sqlEvidence")),
        element("h2", relationship.target.label),
        reference(edge.target, edge.targetField),
        fact,
      );
      property(t("transformType"), edge.transformType);
      property(t("id"), edge.id);
      metadata(edge.metadata);
      return body;
    }
    body.append(
      element("small", t("relation")),
      element("h2", edge.label || relationship.source.label + " → " + relationship.target.label),
    );
    body.append(mapping(edge, true));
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
    if (!context.sql) metadata(field.metadata);
    const actions = element("div");
    actions.className = "wb-trace-actions";
    actions.append(
      button(t("fieldOrigins"), () => context.trace("upstream")),
      button(t("fieldImpact"), () => context.trace("downstream")),
    );
    body.append(actions);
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
          portion(node.fields!, (f) => reference(node.id, f.id)),
        ),
      );
    metadata(node.metadata);
  }
  const compare = context.visible !== context.available;
  body.append(
    element("h3", t("pathSummary")),
    element(
      "small",
      compare
        ? t("visibleTotals") + " · " + t(field ? "column" : "table")
        : field
          ? t("loadedFields")
          : t("loadedTables"),
    ),
  );
  for (const upstream of [true, false]) {
    const path = traceDependencies(context.visible, selected, upstream);
    const available = compare
      ? traceDependencies(context.available, selected, upstream).length
      : path.length;
    const direct = path.filter((n) => n.depth === 1).length;
    const group = disclosure(
      (upstream ? t("upstreamTrace") : t("downstreamTrace")) +
        " · " +
        path.length +
        (compare ? " / " + available : ""),
      element(
        "small",
        t("directLinks") + " " + direct + " · " + t("indirectLinks") + " " + (path.length - direct),
      ),
    );
    body.append(
      onOpen(group, () =>
        portion(path, ({ endpoint }) => reference(endpoint.nodeId, endpoint.fieldId)),
      ),
    );
  }
  if (field) {
    const mappings = context.visible.filter(
      (e) =>
        (e.source === node.id && e.sourceField === field.id) ||
        (e.target === node.id && e.targetField === field.id),
    );
    const rows =
      context.active === "all" || context.active === "original" ? rowEvidence(field) : [];
    const sql = context.sql || rows.length > 0;
    body.append(element("h3", t(sql ? "sqlEvidence" : "transforms")));
    if (!mappings.length && !rows.length) body.append(element("p", t("noTransforms")));
    body.append(
      ...portion(mappings, (edge) => {
        const id = edge.id;
        const upstream = edge.target === node.id && edge.targetField === field.id;
        const fact =
          sql &&
          sqlCard(
            edge,
            upstream
              ? reference(edge.source, edge.sourceField)
              : reference(edge.target, edge.targetField),
            id ? () => context.locate(id) : undefined,
          );
        return fact || mapping(edge);
      }),
    );
    body.append(...rows);
    if (context.sql) metadata(field.metadata);
  }
  return body;
}
