import type { LineageEdge, LineageField, LineageGraphData } from "lineage-viewer";

export const roles = ["value", "filter", "join", "partition", "order"] as const;
export type FieldRole = (typeof roles)[number];
export type RoleFilter = FieldRole | "all" | "original";

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
const text = (value: unknown) => (typeof value === "string" ? value : "");

export function evidence(value: unknown) {
  const info = record(value);
  const branch = info?.["branch"];
  const via = info?.["via"];
  return {
    role: roles.find((role) => role === info?.["role"]),
    clause: text(info?.["clause"]),
    branch:
      Array.isArray(branch) && branch.every((n) => n === 1 || n === 2) ? branch.join(".") : "",
    via: Array.isArray(via)
      ? via.flatMap((step) => {
          const data = record(step);
          const cte = text(data?.["cte"]);
          return cte
            ? [{ cte, field: text(data?.["field"]), expression: text(data?.["expression"]) }]
            : [];
        })
      : [],
  };
}

export function sqlDependencies(field: LineageField) {
  const entries = record(field.metadata?.["sqlglot"])?.["dependencies"];
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((entry) => {
    const info = record(entry);
    const source = text(info?.["source"]).trim();
    return info && source
      ? [
          {
            source,
            sourceField: text(info["sourceField"]).trim(),
            expression: text(info["expression"]),
            role: info["role"],
            info,
          },
        ]
      : [];
  });
}

export function fieldRole(edge: LineageEdge): FieldRole | undefined {
  if (!edge.sourceField || !edge.targetField) return;
  const info = record(edge.metadata?.["sqlglot"]);
  if (info?.["role"] !== undefined) return roles.find((role) => role === info["role"]);
  // The SQL adapter omits metadata for ordinary direct edges in value-only output.
  if (edge.type === undefined || edge.type === "lineage") return "value";
}

function factKey(edge: LineageEdge) {
  return JSON.stringify([
    edge.source,
    edge.sourceField,
    edge.target,
    edge.targetField,
    edge.expression,
    evidence(edge.metadata?.["sqlglot"]),
  ]);
}

/** Keep the imported graph intact. Expand only dependencies with both physical endpoints. */
export function fieldRoles(graph: LineageGraphData) {
  const sources = new Set(graph.nodes.map((n) => n.id));
  const ids = new Set(graph.edges.map((e) => e.id));
  const seen = new Set(
    graph.edges
      .filter((e) => e.metadata?.["sqlglot"] && evidence(e.metadata["sqlglot"]).role)
      .map(factKey),
  );
  const extra: LineageEdge[] = [];
  let serial = 0;
  for (const node of graph.nodes) {
    for (const field of node.fields ?? []) {
      for (const dep of sqlDependencies(field)) {
        const role = roles.find((r) => r === dep.role);
        if (
          !role ||
          role === "value" ||
          !dep.sourceField ||
          !sources.has(dep.source) ||
          dep.source === node.id
        )
          continue;
        const edge: LineageEdge = {
          source: dep.source,
          sourceField: dep.sourceField,
          target: node.id,
          targetField: field.id,
          label: role,
          type: "dependency",
          transformType: "unknown",
          expression: dep.expression,
          metadata: { sqlglot: dep.info, styleToken: role },
        };
        const key = factKey(edge);
        if (seen.has(key)) continue;
        seen.add(key);
        do {
          edge.id = "workbench:sql:" + ++serial;
        } while (ids.has(edge.id));
        extra.push(edge);
      }
    }
  }
  if (!seen.size) return null;
  const edges = extra.length ? [...graph.edges, ...extra] : graph.edges;
  const counts = new Map<FieldRole, number>();
  for (const edge of edges) {
    const role = fieldRole(edge);
    if (role) counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  if (!counts.size) return null;
  const initial: RoleFilter = !extra.length
    ? "all"
    : graph.edges.length && graph.edges.every((e) => fieldRole(e) === "value")
      ? "value"
      : "original";

  function project(role: RoleFilter): LineageGraphData {
    if (role === initial || role === "original") return graph;
    const selected = role === "all" ? edges : edges.filter((e) => fieldRole(e) === role);
    if (!extra.length || role === "value") return { ...graph, edges: selected };
    const fields = new Map<string, Set<string>>();
    for (const edge of extra) {
      if (role !== "all" && fieldRole(edge) !== role) continue;
      const ids = fields.get(edge.source) ?? new Set<string>();
      ids.add(edge.sourceField!);
      fields.set(edge.source, ids);
    }
    const nodes = graph.nodes.map((node) => {
      const ids = fields.get(node.id);
      if (!ids) return node;
      for (const field of node.fields ?? []) ids.delete(field.id);
      return ids.size
        ? { ...node, fields: [...(node.fields ?? []), ...Array.from(ids, (id) => ({ id }))] }
        : node;
    });
    return { ...graph, nodes, edges: selected };
  }
  return { counts, initial, edges, project };
}
