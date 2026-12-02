export const FILTER_FIELDS = [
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

export type FilterClause = {
  field: FilterField;
  op: FilterOp;
  value: unknown;
};

export type ViewFilter = {
  all?: FilterClause[];
  any?: FilterClause[];
};

const FIELD_SET = new Set<string>(FILTER_FIELDS);
const OP_SET = new Set<string>(["eq", "neq", "in", "not_in", "within", "before", "is"]);

function clause(value: unknown): FilterClause | null {
  if (!value || typeof value !== "object") return null;
  const row = value as { field?: unknown; op?: unknown; value?: unknown };
  if (typeof row.field !== "string" || !FIELD_SET.has(row.field)) return null;
  const op = typeof row.op === "string" && OP_SET.has(row.op) ? (row.op as FilterOp) : "eq";
  return { field: row.field as FilterField, op, value: row.value ?? null };
}

export function normalizeViewFilter(input: unknown): ViewFilter {
  const source = input && typeof input === "object" ? (input as { all?: unknown; any?: unknown }) : {};
  const all = Array.isArray(source.all) ? source.all.map(clause).filter((row): row is FilterClause => row !== null) : [];
  const any = Array.isArray(source.any) ? source.any.map(clause).filter((row): row is FilterClause => row !== null) : [];
  return { all, any };
}

/** `7d` or `2w` → day count. Anything else is rejected by the SQL compiler. */
export function windowToDays(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(\d+)([dw])$/.exec(value.trim());
  if (!match?.[1] || !match[2]) return null;
  const count = Number(match[1]);
  if (!Number.isFinite(count) || count <= 0 || count > 3650) return null;
  return match[2] === "w" ? count * 7 : count;
}
