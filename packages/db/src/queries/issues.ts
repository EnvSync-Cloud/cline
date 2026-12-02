import type { WorkflowState } from "@cline/config";
import { WORKFLOW_STATES } from "@cline/config";
import { generateKeyBetween } from "@cline/helpers";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, type Database } from "../client.js";
import { cycles, issueLabels, issues, labels, users } from "../schema/index.js";
import { docs } from "../schema/docs.js";
import { boards, issueViews, projects, teams } from "../schema/workspace.js";
import type { BoardData, BoardFocus, BoardIssue, BoardLabel, CycleItem, MemberItem } from "../view.js";
import { defaultPlacement, listWorkspace } from "./workspace.js";

const LABEL_COLORS = ["#5e6ad2", "#4cb782", "#f2c94c", "#eb5757", "#56b6c2", "#c678dd"];

type QueryExecutor = Pick<Database, "select" | "insert" | "update" | "delete">;

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

async function loadLabels(db: QueryExecutor, issueIds: string[]) {
  const map = new Map<string, BoardLabel[]>();
  if (issueIds.length === 0) return map;
  const rows = await db
    .select({
      issueId: issueLabels.issueId,
      id: labels.id,
      name: labels.name,
      color: labels.color,
    })
    .from(issueLabels)
    .innerJoin(labels, eq(issueLabels.labelId, labels.id))
    .where(inArray(issueLabels.issueId, issueIds));
  for (const row of rows) {
    const list = map.get(row.issueId) ?? [];
    list.push({ id: row.id, name: row.name, color: row.color });
    map.set(row.issueId, list);
  }
  return map;
}

export type IssueFilter = {
  id?: string;
  boardId?: string | null;
  teamId?: string | null;
  projectId?: string | null;
  assigneeId?: string | null;
  states?: WorkflowState[] | null;
};

function toIssue(
  row: {
    id: string;
    number: number;
    title: string;
    state: WorkflowState;
    rank: string;
    cycleId: string | null;
    cycleName: string | null;
    points: number | null;
    assigneeId: string | null;
    assigneeName: string | null;
    assigneeEmail: string | null;
    priority: string;
    description: string;
    descriptionDocId: string | null;
    boardId: string | null;
    teamId: string | null;
    teamKey: string | null;
    teamName: string | null;
    projectId: string | null;
    projectName: string | null;
    createdAt: Date;
    updatedAt: Date;
  },
  labelMap: Map<string, BoardLabel[]>,
): BoardIssue {
  return {
    id: row.id,
    number: row.number,
    title: row.title,
    state: row.state,
    rank: row.rank,
    cycleId: row.cycleId,
    cycleName: row.cycleName,
    points: row.points,
    assigneeId: row.assigneeId,
    assigneeName: row.assigneeName,
    assigneeEmail: row.assigneeEmail,
    priority: row.priority || "none",
    description: row.description ?? "",
    descriptionDocId: row.descriptionDocId,
    boardId: row.boardId,
    teamId: row.teamId,
    teamKey: row.teamKey,
    teamName: row.teamName,
    projectId: row.projectId,
    projectName: row.projectName,
    labels: labelMap.get(row.id) ?? [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function selectIssues(db: QueryExecutor, filter: IssueFilter = {}) {
  const conditions = [];
  if (filter.id) conditions.push(eq(issues.id, filter.id));
  if (filter.boardId) conditions.push(eq(issues.boardId, filter.boardId));
  if (filter.teamId) conditions.push(eq(issues.teamId, filter.teamId));
  if (filter.projectId) conditions.push(eq(issues.projectId, filter.projectId));
  if (filter.assigneeId) conditions.push(eq(issues.assigneeId, filter.assigneeId));
  if (filter.states && filter.states.length > 0) conditions.push(inArray(issues.state, filter.states));
  const rows = await db
    .select({
      id: issues.id,
      number: issues.number,
      title: issues.title,
      state: issues.state,
      rank: issues.rank,
      cycleId: issues.cycleId,
      cycleName: cycles.name,
      points: issues.points,
      assigneeId: issues.assigneeId,
      assigneeName: users.name,
      assigneeEmail: users.email,
      priority: issues.priority,
      description: issues.description,
      descriptionDocId: issues.descriptionDocId,
      boardId: issues.boardId,
      teamId: issues.teamId,
      teamKey: teams.key,
      teamName: teams.name,
      projectId: issues.projectId,
      projectName: projects.name,
      createdAt: issues.createdAt,
      updatedAt: issues.updatedAt,
    })
    .from(issues)
    .leftJoin(cycles, eq(issues.cycleId, cycles.id))
    .leftJoin(users, eq(issues.assigneeId, users.id))
    .leftJoin(teams, eq(issues.teamId, teams.id))
    .leftJoin(boards, eq(issues.boardId, boards.id))
    .leftJoin(projects, eq(issues.projectId, projects.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(issues.rank));
  const labelMap = await loadLabels(db, rows.map((row) => row.id));
  return rows.map((row) => toIssue(row, labelMap));
}

export async function nextRankForState(state: WorkflowState): Promise<string> {
  const db = getDb();
  const rows = await db.select({ rank: issues.rank }).from(issues).where(eq(issues.state, state)).orderBy(desc(issues.rank)).limit(1);
  return generateKeyBetween(rows[0]?.rank ?? null, null);
}

export type BoardQuery = IssueFilter & {
  viewId?: string | null;
  scope?: string | null;
};

export async function getBoardData(query: BoardQuery = {}): Promise<BoardData> {
  const db = getDb();
  const workspace = await listWorkspace();
  let filter: IssueFilter = {
    boardId: query.boardId,
    teamId: query.teamId,
    projectId: query.projectId,
    assigneeId: query.assigneeId,
    states: query.states,
  };
  let viewName: string | null = null;
  if (query.viewId) {
    const [view] = await db.select().from(issueViews).where(eq(issueViews.id, query.viewId)).limit(1);
    if (view) {
      viewName = view.name;
      filter = {
        boardId: view.boardId,
        teamId: view.teamId,
        projectId: view.projectId,
        assigneeId: view.assigneeId,
        states: view.state ? [view.state] : query.states,
      };
    }
  }
  const [issueRows, cycleRows, labelRows, memberRows] = await Promise.all([
    selectIssues(db, filter),
    db.select().from(cycles).orderBy(desc(cycles.createdAt)),
    db.select().from(labels).orderBy(asc(labels.name)),
    db.select({ id: users.id, name: users.name, email: users.email, role: users.role }).from(users).orderBy(asc(users.email)),
  ]);
  const cycleItems: CycleItem[] = cycleRows.map((cycle) => ({
    id: cycle.id,
    name: cycle.name,
    startsAt: iso(cycle.startsAt),
    endsAt: iso(cycle.endsAt),
  }));
  const board = workspace.boards.find((item) => item.id === filter.boardId);
  const team = workspace.teams.find((item) => item.id === filter.teamId);
  const project = workspace.projects.find((item) => item.id === filter.projectId);
  const focus: BoardFocus = {
    boardId: filter.boardId ?? null,
    teamId: filter.teamId ?? null,
    projectId: filter.projectId ?? null,
    assigneeId: filter.assigneeId ?? null,
    viewId: query.viewId ?? null,
    scope: query.scope ?? null,
    title: viewName || board?.name || project?.name || (team ? `${team.name} issues` : query.scope === "mine" ? "My issues" : query.scope === "active" ? "Active" : "All issues"),
  };
  return {
    issues: issueRows,
    cycles: cycleItems,
    labels: labelRows.map((label) => ({ id: label.id, name: label.name, color: label.color })),
    members: memberRows,
    ...workspace,
    focus,
  };
}

export async function getIssueById(id: string): Promise<BoardIssue | null> {
  const rows = await selectIssues(getDb(), { id });
  return rows[0] ?? null;
}

export async function getIssueByNumber(number: number): Promise<BoardIssue | null> {
  const db = getDb();
  const found = await db.select({ id: issues.id }).from(issues).where(eq(issues.number, number)).limit(1);
  if (!found[0]) return null;
  return getIssueById(found[0].id);
}

export async function createIssue(input: {
  title: string;
  state?: WorkflowState;
  rank?: string;
  cycleId?: string | null;
  assigneeId?: string | null;
  points?: number | null;
  priority?: string | null;
  description?: string;
  labelIds?: string[];
  createdBy?: string | null;
  source?: string | null;
  externalKey?: string | null;
  boardId?: string | null;
  teamId?: string | null;
  projectId?: string | null;
}): Promise<BoardIssue> {
  const db = getDb();
  const state = input.state && WORKFLOW_STATES.includes(input.state) ? input.state : "Backlog";
  const rank = input.rank ?? (await nextRankForState(state));
  const placement = await defaultPlacement();
  const boardId = input.boardId ?? placement.boardId;
  const teamId = input.teamId ?? placement.teamId;
  const issueId = await db.transaction(async (tx) => {
    const [doc] = await tx
      .insert(docs)
      .values({
        kind: "issue_description",
        title: input.title,
        rank: "a0",
        createdBy: input.createdBy ?? null,
      })
      .returning({ id: docs.id });
    if (!doc) throw new Error("Failed to create the issue description");
    const [issue] = await tx
      .insert(issues)
      .values({
        title: input.title,
        descriptionDocId: doc.id,
        state,
        rank,
        cycleId: input.cycleId ?? null,
        assigneeId: input.assigneeId ?? null,
        points: input.points ?? null,
        priority: input.priority || "none",
        description: input.description ?? "",
        createdBy: input.createdBy ?? null,
        source: input.source ?? null,
        externalKey: input.externalKey ?? null,
        boardId,
        teamId,
        projectId: input.projectId ?? null,
      })
      .returning({ id: issues.id });
    if (!issue) throw new Error("Failed to create the issue");
    if (input.labelIds && input.labelIds.length > 0) {
      await tx.insert(issueLabels).values(input.labelIds.map((labelId) => ({ issueId: issue.id, labelId })));
    }
    return issue.id;
  });
  const created = await getIssueById(issueId);
  if (!created) throw new Error("Failed to load the new issue");
  return created;
}

export async function updateIssue(input: {
  id: string;
  title?: string;
  state?: WorkflowState;
  cycleId?: string | null;
  assigneeId?: string | null;
  points?: number | null;
  priority?: string | null;
  description?: string;
  rank?: string;
  boardId?: string | null;
  teamId?: string | null;
  projectId?: string | null;
}): Promise<BoardIssue | null> {
  const db = getDb();
  const patch: Partial<typeof issues.$inferInsert> = { updatedAt: new Date() };
  if (input.title !== undefined) patch.title = input.title;
  if (input.state !== undefined) patch.state = input.state;
  if (input.cycleId !== undefined) patch.cycleId = input.cycleId;
  if (input.assigneeId !== undefined) patch.assigneeId = input.assigneeId;
  if (input.points !== undefined) patch.points = input.points;
  if (input.priority !== undefined) patch.priority = input.priority || "none";
  if (input.description !== undefined) patch.description = input.description;
  if (input.rank !== undefined) patch.rank = input.rank;
  if (input.boardId !== undefined) patch.boardId = input.boardId;
  if (input.teamId !== undefined) patch.teamId = input.teamId;
  if (input.projectId !== undefined) patch.projectId = input.projectId;
  const [updated] = await db.update(issues).set(patch).where(eq(issues.id, input.id)).returning({ id: issues.id, descriptionDocId: issues.descriptionDocId });
  if (!updated) return null;
  if (input.title !== undefined && updated.descriptionDocId) {
    await db.update(docs).set({ title: input.title, updatedAt: new Date() }).where(eq(docs.id, updated.descriptionDocId));
  }
  return getIssueById(updated.id);
}

export async function moveIssue(input: { id: string; state: WorkflowState; beforeId: string | null; afterId: string | null }): Promise<BoardIssue | null> {
  const db = getDb();
  const before = input.beforeId
    ? await db.select({ rank: issues.rank }).from(issues).where(eq(issues.id, input.beforeId)).limit(1)
    : [];
  const after = input.afterId
    ? await db.select({ rank: issues.rank }).from(issues).where(eq(issues.id, input.afterId)).limit(1)
    : [];
  const rank = generateKeyBetween(before[0]?.rank ?? null, after[0]?.rank ?? null);
  return updateIssue({ id: input.id, state: input.state, rank });
}

export async function setIssueLabels(issueId: string, labelIds: string[]): Promise<BoardIssue | null> {
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.delete(issueLabels).where(eq(issueLabels.issueId, issueId));
    if (labelIds.length > 0) {
      await tx.insert(issueLabels).values(labelIds.map((labelId) => ({ issueId, labelId })));
    }
    await tx.update(issues).set({ updatedAt: new Date() }).where(eq(issues.id, issueId));
  });
  return getIssueById(issueId);
}

export async function createCycle(input: { name: string; startsAt?: string | null; endsAt?: string | null }): Promise<CycleItem> {
  const db = getDb();
  const [cycle] = await db
    .insert(cycles)
    .values({
      name: input.name,
      startsAt: input.startsAt ? new Date(input.startsAt) : null,
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
    })
    .returning();
  if (!cycle) throw new Error("Failed to create the cycle");
  return { id: cycle.id, name: cycle.name, startsAt: iso(cycle.startsAt), endsAt: iso(cycle.endsAt) };
}

export async function ensureLabel(name: string, color = "#eb5757"): Promise<BoardLabel> {
  const db = getDb();
  const existing = await db.select().from(labels).where(eq(labels.name, name)).limit(1);
  if (existing[0]) return { id: existing[0].id, name: existing[0].name, color: existing[0].color };
  return createLabel({ name, color });
}

export async function createLabel(input: { name: string; color?: string }): Promise<BoardLabel> {
  const db = getDb();
  const count = await db.select({ id: labels.id }).from(labels);
  const [label] = await db
    .insert(labels)
    .values({ name: input.name, color: input.color || LABEL_COLORS[count.length % LABEL_COLORS.length] || "#5e6ad2" })
    .returning();
  if (!label) throw new Error("Failed to create the label");
  return { id: label.id, name: label.name, color: label.color };
}

export async function findIssueByExternalKey(externalKey: string): Promise<BoardIssue | null> {
  const db = getDb();
  const rows = await db.select({ id: issues.id }).from(issues).where(eq(issues.externalKey, externalKey)).limit(1);
  if (!rows[0]) return null;
  return getIssueById(rows[0].id);
}
