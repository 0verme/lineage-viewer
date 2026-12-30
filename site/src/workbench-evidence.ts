import type { LineageEdge, LineageField } from "lineage-viewer";
import { element } from "./dom.js";
import { t } from "./i18n.js";
import { button } from "./workbench-controls.js";
import {
  evidence,
  fieldRole,
  roles,
  sqlDependencies,
  type FieldRole,
  type RoleFilter,
  type fieldRoles,
} from "./workbench-sql.js";

export function roleControls(
  model: ReturnType<typeof fieldRoles>,
  active: RoleFilter,
  change: (role: RoleFilter) => void,
) {
  const bar = element("div");
  bar.className = "wb-roles";
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", t("fieldRole"));
  bar.hidden = !model;
  if (!model) return bar;
  bar.append(element("strong", t("fieldRole")));
  function add(role: RoleFilter, count?: number) {
    if (count === 0) return;
    const label = t(`sqlRole_${role}`);
    const control = button(label, () => {
      if (role === active) return;
      active = role;
      for (const other of bar.querySelectorAll("button"))
        other.setAttribute("aria-pressed", String(control === other));
      change(role);
    });
    control.dataset["role"] = role;
    control.setAttribute("aria-pressed", String(active === role));
    if (count !== undefined) control.append(element("span", String(count)));
    bar.append(control);
  }
  if (model.initial === "original") add("original");
  add("all", model.edges.filter((e) => e.sourceField !== undefined).length);
  for (const role of roles) add(role, model.counts.get(role) ?? 0);
  if (model.initial !== "all") bar.append(element("small", t("sqlAvailable")));
  return bar;
}

function card(
  role: FieldRole | "rows",
  value: unknown,
  expression: string | undefined,
  endpoint: HTMLElement,
  locate?: () => void,
) {
  const info = evidence(value);
  const article = element("article");
  article.className = "sql-fact";
  article.dataset["role"] = role;
  const heading = element("div");
  heading.append(element("strong", t(`sqlRole_${role}`)));
  if (info.branch) heading.append(element("small", t("sqlBranch", { branch: info.branch })));
  if (locate) heading.append(button(t("sqlFocus"), locate, "locate"));
  article.append(heading, endpoint);
  for (const step of info.via) {
    if (step.field)
      article.append(element("code", step.cte + "." + step.field + " = " + step.expression));
    else article.append(element("small", "CTE · " + step.cte));
  }
  const sql = [info.clause, expression].filter(Boolean).join(" ");
  if (sql) article.append(element("pre", sql));
  return article;
}

export function sqlCard(edge: LineageEdge, endpoint: HTMLElement, locate?: () => void) {
  const role = fieldRole(edge);
  if (!role) return null;
  return card(role, edge.metadata?.["sqlglot"], edge.expression, endpoint, locate);
}

// Row counts carry evidence but never create a synthetic column or a clickable wire.
export function rowEvidence(field: LineageField) {
  return sqlDependencies(field).flatMap((d) =>
    d.role === "rows" ? [card("rows", d.info, d.expression, element("b", d.source))] : [],
  );
}

export interface InspectorContext {
  visible: readonly LineageEdge[];
  available: readonly LineageEdge[];
  sql: boolean;
  active: RoleFilter;
  locate: (id: string) => void;
  trace: (direction: "upstream" | "downstream") => void;
}
