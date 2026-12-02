import type { ViewLayout, ViewScope, WorkflowState } from "@cline/config";
import { VIEW_LAYOUTS, VIEW_SCOPES, WORKFLOW_STATES } from "@cline/config/constants";
import { normalizeViewFilter, windowToDays, type FilterClause, type ViewFilter } from "@cline/helpers";
import { and, asc, eq, sql, type SQL } from "drizzle-orm";
import { asRows, getDb } from "../client.js";
import { issues } from "../schema/issues.js";
import { teamMembers } from "../schema/workspace.js";
import { issueViews } from "../schema/views.js";
import type { ViewItem } from "../view.js";

function toView(view: typeof issueViews.$inferSelect): ViewItem {
  return {
    id: view.id,
    name: view.name,
    description: view.description,
    boardId: view.boardId,
    teamId: view.teamId,
    projectId: view.projectId,
    assigneeId: view.assigneeId,
    state: view.state,
    scope: view.scope,
    ownerId: view.ownerId,
    filters: normalizeViewFilter(view.filters),
    layout: view.layout,
    groupBy: view.groupBy,
    shared: view.shared,
  };
}

export async function listViews(): Promise<ViewItem[]> {
  const rows = await getDb().select().from(issueViews).orderBy(asc(issueViews.name));
  return rows.map(toView);
}

export async function getView(id: string): Promise<ViewItem | null> {
  const [row] = await getDb().select().from(issueViews).where(eq(issueViews.id, id)).limit(1);
  return row ? toView(row) : null;
}

export async function createView(input: {
  name: string;
  description?: string;
  boardId?: string | null;
  teamId?: string | null;
  projectId?: string | null;
  assigneeId?: string | null;
  state?: WorkflowState | null;
  createdBy?: string | null;
  scope?: ViewScope;
  ownerId?: string | null;
  filters?: ViewFilter;
  layout?: ViewLayout;
  groupBy?: string | null;
  shared?: boolean;
}): Promise<ViewItem> {
  const name = input.name.trim();
  if (!name) throw new Error("A view needs a name.");
  const scope = input.scope ?? (input.teamId ? "team" : "personal");
  if (!VIEW_SCOPES.includes(scope)) throw new Error("Unknown view scope.");
  const layout = input.layout ?? "list";
  if (!VIEW_LAYOUTS.includes(layout)) throw new Error("Unknown view layout.");
  const filters = normalizeViewFilter(input.filters ?? { all: [], any: [] });
  const [view] = await getDb()
    .insert(issueViews)
    .values({
      name,
      description: input.description?.trim() ?? "",
      boardId: input.boardId ?? null,
      teamId: input.teamId ?? null,
      projectId: input.projectId ?? null,
      assigneeId: input.assigneeId ?? null,
      state: input.state ?? null,
      createdBy: input.createdBy ?? null,
      scope,
      ownerId: input.ownerId ?? input.createdBy ?? null,
      filters,
      layout,
      groupBy: input.groupBy ?? null,
      shared: input.shared ?? scope === "workspace",
    })
    .returning();
  if (!view) throw new Error("Failed to create the view");
  return toView(view);
}

export async function updateView(input: {
  id: string;
  name?: string;
  description?: string;
  scope?: ViewScope;
  teamId?: string | null;
  filters?: ViewFilter;
  layout?: ViewLayout;
  groupBy?: string | null;
  shared?: boolean;
  actorId: string;
  actorRole: "admin" | "member";
}): Promise<ViewItem> {
  const current = await getView(input.id);
  if (!current) throw new Error("View not found.");
  await assertCanEditView(current, input.actorId, input.actorRole);
  const patch: Partial<typeof issueViews.$inferInsert> = { updatedAt: new Date() };
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.description !== undefined) patch.description = input.description;
  if (input.scope !== undefined) patch.scope = input.scope;
  if (input.teamId !== undefined) patch.teamId = input.teamId;
  if (input.layout !== undefined) patch.layout = input.layout;
  if (input.groupBy !== undefined) patch.groupBy = input.groupBy;
  if (input.shared !== undefined) patch.shared = input.shared;
  if (input.filters !== undefined) {
    patch.filters = normalizeViewFilter(input.filters);
    patch.state = null;
    patch.assigneeId = null;
    patch.projectId = null;
  }
  await getDb().update(issueViews).set(patch).where(eq(issueViews.id, input.id));
  const saved = await getView(input.id);
  if (!saved) throw new Error("View not found.");
  return saved;
}

export async function deleteView(id: string, actorId: string, actorRole: "admin" | "member"): Promise<void> {
  const current = await getView(id);
  if (!current) return;
  if (current.scope === "workspace" && current.name === "All issues") throw new Error("The All issues view stays.");
  await assertCanEditView(current, actorId, actorRole);
  await getDb().delete(issueViews).where(eq(issueViews.id, id));
}

export async function assertCanReadView(view: ViewItem, actorId: string, actorRole: "admin" | "member"): Promise<void> {
  if (actorRole === "admin" || view.scope === "workspace" || view.ownerId === actorId || view.shared) return;
  if (view.scope === "team" && view.teamId && (await memberOf(actorId, view.teamId))) return;
  throw new Error("You cannot open this view.");
}

async function assertCanEditView(view: ViewItem, actorId: string, actorRole: "admin" | "member"): Promise<void> {
  if (actorRole === "admin" || view.ownerId === actorId) return;
  throw new Error("You cannot edit this view.");
}

async function memberOf(userId: string, teamId: string): Promise<boolean> {
  const [row] = await getDb().select({ userId: teamMembers.userId }).from(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId))).limit(1);
  return Boolean(row);
}

function textValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function clauseSql(clause: FilterClause, meId: string | null): SQL | null {
  const raw = clause.value === "me" ? meId : clause.value;
  if (clause.field === "hasAssignee") {
    const present = raw !== false && raw !== "false" && raw !== "no";
    return present ? sql`${issues.assigneeId} IS NOT NULL` : sql`${issues.assigneeId} IS NULL`;
  }
  if (clause.field === "createdWithin" || clause.field === "updatedWithin") {
    const days = windowToDays(raw);
    if (!days) return null;
    const column = clause.field === "createdWithin" ? issues.createdAt : issues.updatedAt;
    return sql`${column} >= now() - (${days}::int * interval '1 day')`;
  }
  if (clause.field === "dueBefore") {
    const value = textValue(raw);
    if (!value) return null;
    return sql`${issues.dueDate} IS NOT NULL AND ${issues.dueDate} <= ${value}`;
  }
  if (clause.field === "state") {
    const values = (Array.isArray(raw) ? raw : [raw]).map(String).filter((state) => WORKFLOW_STATES.includes(state as WorkflowState));
    if (values.length === 0) return null;
    const list = sql.join(values.map((state) => sql`${state}::workflow_state`), sql`, `);
    return clause.op === "neq" || clause.op === "not_in" ? sql`${issues.state} <> ALL(ARRAY[${list}])` : sql`${issues.state} = ANY(ARRAY[${list}])`;
  }
  if (clause.field === "category") {
    const value = textValue(raw);
    if (!value) return null;
    return sql`${issues.workflowStateId} IN (SELECT id FROM workflow_states WHERE category = ${value})`;
  }
  const column =
    clause.field === "assignee" ? issues.assigneeId :
    clause.field === "team" ? issues.teamId :
    clause.field === "project" ? issues.projectId :
    clause.field === "cycle" ? issues.cycleId :
    clause.field === "sprint" ? issues.sprintId :
    clause.field === "release" ? issues.releaseId :
    clause.field === "priority" ? issues.priority :
    clause.field === "estimate" ? issues.estimate :
    clause.field === "label" ? null :
    null;
  if (clause.field === "label") {
    const value = textValue(raw);
    if (!value) return null;
    return sql`EXISTS (SELECT 1 FROM issue_labels il WHERE il.issue_id = ${issues.id} AND il.label_id = ${value}::uuid)`;
  }
  if (clause.field === "project") {
    const value = textValue(raw);
    if (!value) return null;
    return sql`(${issues.projectId} = ${value}::uuid OR EXISTS (SELECT 1 FROM issue_projects ip WHERE ip.issue_id = ${issues.id} AND ip.project_id = ${value}::uuid))`;
  }
  if (!column) return null;
  if (raw == null || raw === "none") return sql`${column} IS NULL`;
  const value = textValue(raw);
  if (!value) return null;
  const uuidField = clause.field === "assignee" || clause.field === "team" || clause.field === "cycle" || clause.field === "sprint" || clause.field === "release";
  if (uuidField) return clause.op === "neq" ? sql`${column} IS DISTINCT FROM ${value}::uuid` : sql`${column} = ${value}::uuid`;
  if (clause.field === "estimate") return clause.op === "neq" ? sql`${column} IS DISTINCT FROM ${value}::numeric` : sql`${column} = ${value}::numeric`;
  return clause.op === "neq" ? sql`${column} IS DISTINCT FROM ${value}` : sql`${column} = ${value}`;
}

export function compileViewFilter(filter: ViewFilter, meId: string | null): SQL | undefined {
  const normalized = normalizeViewFilter(filter);
  const all = (normalized.all ?? []).map((clause) => clauseSql(clause, meId)).filter((part): part is SQL => part !== null);
  const any = (normalized.any ?? []).map((clause) => clauseSql(clause, meId)).filter((part): part is SQL => part !== null);
  const parts: SQL[] = [];
  if (all.length > 0) parts.push(sql.join(all, sql` AND `));
  if (any.length > 0) parts.push(sql`(${sql.join(any, sql` OR `)})`);
  if (parts.length === 0) return undefined;
  return sql.join(parts, sql` AND `);
}

export type ViewIssueRow = { id: string; number: number; title: string; state: string };

export async function runView(viewId: string, actorId: string, actorRole: "admin" | "member"): Promise<ViewIssueRow[]> {
  const view = await getView(viewId);
  if (!view) throw new Error("View not found.");
  await assertCanReadView(view, actorId, actorRole);
  const compiled = compileViewFilter(normalizeViewFilter(view.filters), actorId);
  const parts: SQL[] = [sql`trashed_at IS NULL`];
  if (compiled) parts.push(compiled);
  const hasFilter = (view.filters.all?.length ?? 0) + (view.filters.any?.length ?? 0) > 0;
  if (!hasFilter) {
    if (view.boardId) parts.push(sql`board_id = ${view.boardId}::uuid`);
    if (view.teamId) parts.push(sql`team_id = ${view.teamId}::uuid`);
    if (view.projectId) parts.push(sql`project_id = ${view.projectId}::uuid`);
    if (view.assigneeId) parts.push(sql`assignee_id = ${view.assigneeId}::uuid`);
    if (view.state) parts.push(sql`state = ${view.state}::workflow_state`);
  }
  const rows = await getDb().execute<{ id: string; number: number; title: string; state: string }>(
    sql`SELECT id, number, title, state::text AS state FROM issues WHERE ${sql.join(parts, sql` AND `)} ORDER BY rank LIMIT 500`,
  );
  return asRows<{ id: string; number: number | string; title: string; state: string }>(rows).map((row) => ({
    id: row.id,
    number: Number(row.number),
    title: row.title,
    state: row.state,
  }));
}

export async function visibleViews(actorId: string, actorRole: "admin" | "member"): Promise<ViewItem[]> {
  const views = await listViews();
  const visible: ViewItem[] = [];
  for (const view of views) {
    try {
      await assertCanReadView(view, actorId, actorRole);
      visible.push(view);
    } catch {
      continue;
    }
  }
  return visible;
}
