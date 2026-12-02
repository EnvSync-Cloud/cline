import type { ViewItem } from "@cline/db";
import type { ViewListRow } from "./load";

const FILTER_FIELDS = [
  "state",
  "category",
  "assignee",
  "team",
  "project",
  "label",
  "priority",
  "estimate",
  "createdWithin",
  "updatedWithin",
  "dueBefore",
  "cycle",
  "sprint",
  "release",
  "hasAssignee",
] as const;

export type FilterField = (typeof FILTER_FIELDS)[number];
export type FilterOp = "eq" | "neq" | "in" | "not_in" | "within" | "before" | "is";
export type FilterClause = { field: FilterField; op: FilterOp; value: unknown };
export type ViewFilter = { all?: FilterClause[]; any?: FilterClause[] };

/** `7d` or `2w` → day count. Inlined so this client module never imports `@cline/helpers`. */
export function windowToDays(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(\d+)([dw])$/.exec(value.trim());
  if (!match?.[1] || !match[2]) return null;
  const count = Number(match[1]);
  if (!Number.isFinite(count) || count <= 0 || count > 3650) return null;
  return match[2] === "w" ? count * 7 : count;
}

export type DraftClause = { field: FilterField; op: FilterOp; value: string };

export const FIELD_LABEL: Record<FilterField, string> = {
  state: "Status",
  category: "Status type",
  assignee: "Assignee",
  team: "Team",
  project: "Project",
  label: "Label",
  priority: "Priority",
  estimate: "Estimate",
  createdWithin: "Created",
  updatedWithin: "Updated",
  dueBefore: "Due date",
  cycle: "Cycle",
  sprint: "Sprint",
  release: "Release",
  hasAssignee: "Assignee",
};

export const FILTER_FIELD_OPTIONS: { id: FilterField; label: string }[] = (Object.keys(FIELD_LABEL) as FilterField[]).map((id) => ({
  id,
  label: FIELD_LABEL[id],
}));

export function clausesFromView(view: ViewItem): DraftClause[] {
  return (view.filters.all ?? []).map((clause) => ({
    field: clause.field as FilterField,
    op: (clause.op as FilterOp) || "eq",
    value: clause.value == null ? "" : String(clause.value),
  }));
}

export function implicitClauses(view: ViewItem): DraftClause[] {
  const has = (view.filters.all?.length ?? 0) + (view.filters.any?.length ?? 0) > 0;
  if (has) return [];
  const clauses: DraftClause[] = [];
  if (view.teamId) clauses.push({ field: "team", op: "eq", value: view.teamId });
  if (view.projectId) clauses.push({ field: "project", op: "eq", value: view.projectId });
  if (view.assigneeId) clauses.push({ field: "assignee", op: "eq", value: view.assigneeId });
  if (view.state) clauses.push({ field: "state", op: "eq", value: view.state });
  return clauses;
}

export function toViewFilter(clauses: DraftClause[]): ViewFilter {
  return {
    all: clauses
      .filter((clause) => clause.value || clause.field === "hasAssignee")
      .map((clause) => ({ field: clause.field, op: clause.op, value: clause.value })),
    any: [],
  };
}

function inWindow(iso: string | null, value: unknown): boolean {
  const days = windowToDays(value);
  if (!days || !iso) return false;
  const stamp = new Date(iso).getTime();
  if (Number.isNaN(stamp)) return false;
  return stamp >= Date.now() - days * 24 * 60 * 60 * 1000;
}

function asList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (value == null || value === "") return [];
  return [String(value)];
}

function eq(actual: string | null | undefined, expected: string, op: FilterOp): boolean {
  const has = (actual ?? "") === expected;
  return op === "neq" || op === "not_in" ? !has : has;
}

export function rowMatchesClause(row: ViewListRow, clause: DraftClause | FilterClause, meId: string): boolean {
  const raw = clause.value === "me" ? meId : clause.value;
  const op = clause.op;

  if (clause.field === "hasAssignee") {
    const present = raw !== false && raw !== "false" && raw !== "no" && raw !== "unassigned";
    return present ? Boolean(row.assignee) : !row.assignee;
  }
  if (clause.field === "createdWithin") return inWindow(row.createdAt, raw);
  if (clause.field === "updatedWithin") return inWindow(row.updatedAt, raw);
  if (clause.field === "dueBefore") {
    if (!row.dueDate || !raw) return false;
    return row.dueDate <= String(raw);
  }
  if (clause.field === "state") {
    const values = asList(raw);
    if (values.length === 0) return true;
    const hit = values.some((value) => value === row.state || value === row.statusName);
    return op === "neq" || op === "not_in" ? !hit : hit;
  }
  if (clause.field === "category") {
    const value = String(raw ?? "").toLowerCase();
    if (!value) return true;
    const hit = row.statusKind === value || row.statusKind === value.replace("in progress", "progress") || row.statusName.toLowerCase() === value;
    return op === "neq" ? !hit : hit;
  }
  if (clause.field === "assignee") {
    if (raw == null || raw === "" || raw === "none" || raw === "unassigned") return op === "neq" ? Boolean(row.assignee) : !row.assignee;
    return eq(row.assignee?.id, String(raw), op);
  }
  if (clause.field === "team") return eq(row.teamId, String(raw ?? ""), op);
  if (clause.field === "project") {
    if (raw == null || raw === "" || raw === "none") return op === "neq" ? Boolean(row.project) : !row.project;
    return eq(row.project?.id, String(raw), op);
  }
  if (clause.field === "label") {
    const hit = row.labels.some((label) => label.id === String(raw) || label.name === String(raw));
    return op === "neq" ? !hit : hit;
  }
  if (clause.field === "priority") return eq(row.priority, String(raw ?? "none"), op);
  if (clause.field === "estimate") {
    if (raw == null || raw === "" || raw === "none") return op === "neq" ? row.estimate != null : row.estimate == null;
    return eq(row.estimate == null ? "" : String(row.estimate), String(raw), op);
  }
  if (clause.field === "cycle") return eq(row.cycleId, String(raw ?? ""), op);
  if (clause.field === "sprint") return eq(row.sprintId, String(raw ?? ""), op);
  if (clause.field === "release") return eq(row.releaseId, String(raw ?? ""), op);
  return true;
}

export function rowMatchesView(row: ViewListRow, view: ViewItem, clauses: DraftClause[], meId: string): boolean {
  const active = clauses.length > 0 ? clauses : implicitClauses(view);
  return active.every((clause) => !clause.value && clause.field !== "hasAssignee" ? true : rowMatchesClause(row, clause, meId));
}

export function draftEquals(a: DraftClause[], b: DraftClause[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((clause, index) => {
    const other = b[index];
    return other && clause.field === other.field && clause.op === other.op && clause.value === other.value;
  });
}

export function windowLabel(value: string): string {
  const days = windowToDays(value);
  if (!days) return value;
  if (days % 7 === 0) return days === 7 ? "in 7 days" : `in ${days / 7} weeks`;
  return days === 1 ? "in 1 day" : `in ${days} days`;
}
