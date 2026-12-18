import type { WorkflowState } from "@cline/config";
import { categoryToLegacyState, displayIssueKey, ISSUE_KEY_PREFIX, LEGACY_STATE_TO_CATEGORY, parseIssueKey, WORKFLOW_STATES } from "@cline/config/constants";
import { assertEstimate, canMoveToState, generateKeyBetween, normalizeViewFilter, pickStateForLegacy, pointsForEstimate, wouldParentCycle } from "@cline/helpers";
import { and, asc, desc, eq, exists, ilike, inArray, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { asRows, getDb, type Database } from "../client.js";
import { emitIssueMutation, emitMentionScan, type IssueMutationOrigin } from "../hooks.js";
import { cycles, issueLabels, issueProjects, issues, labels, users } from "../schema/index.js";
import { oauthApps } from "../schema/oauth.js";
import { docs } from "../schema/docs.js";
import { releases } from "../schema/releases.js";
import { externalLinks } from "../schema/repos.js";
import { boards, issueViews, projects, teams } from "../schema/workspace.js";
import { workflowStates } from "../schema/workflows.js";
import type { BoardData, BoardFocus, BoardIssue, BoardLabel, CycleItem } from "../view.js";
import { assertCanAssignCycle, autoAddStarted } from "./cycles.js";
import { notifyIssue, recordIssueActivity } from "./issue-activity.js";
import { notifyIssueAudience } from "./notifications.js";
import { bumpProjectStats } from "./stats.js";
import { compileViewFilter } from "./views.js";
import { resolveWorkflow } from "./workflows.js";
import { noteUsageSoon } from "./usage.js";
import { defaultPlacement, listWorkspace } from "./workspace.js";

type QueryExecutor = Pick<Database, "select" | "insert" | "update" | "delete">;
type Writer = Pick<Database, "execute">;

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
  parentId?: string | null;
  cycleId?: string | null;
  includeTrashed?: boolean;
  delegated?: boolean;
  delegateAppId?: string | null;
  extraSql?: SQL;
};

function asNumber(value: string | number | null | undefined): number | null {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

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
    assigneeAvatarUrl: string | null;
    priority: string;
    description: string;
    descriptionDocId: string | null;
    boardId: string | null;
    teamId: string | null;
    teamKey: string | null;
    teamName: string | null;
    projectId: string | null;
    projectName: string | null;
    teamNumber: number | null;
    estimate: string | number | null;
    dueDate: string | null;
    parentId: string | null;
    completedAt: Date | null;
    canceledAt: Date | null;
    trashedAt: Date | null;
    workflowStateId: string | null;
    workflowStateName: string | null;
    releaseId: string | null;
    releaseName: string | null;
    releaseDate: string | null;
    publicOnRoadmap: boolean;
    delegateAppId: string | null;
    delegateAppName: string | null;
    delegatedBy: string | null;
    delegatedAt: Date | null;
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
    assigneeAvatarUrl: row.assigneeAvatarUrl,
    priority: row.priority || "none",
    description: row.description ?? "",
    descriptionDocId: row.descriptionDocId,
    boardId: row.boardId,
    teamId: row.teamId,
    teamKey: row.teamKey,
    teamName: row.teamName,
    projectId: row.projectId,
    projectName: row.projectName,
    teamNumber: row.teamNumber,
    estimate: asNumber(row.estimate),
    dueDate: row.dueDate,
    parentId: row.parentId,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    canceledAt: row.canceledAt ? row.canceledAt.toISOString() : null,
    trashedAt: row.trashedAt ? row.trashedAt.toISOString() : null,
    labels: labelMap.get(row.id) ?? [],
    workflowStateId: row.workflowStateId,
    workflowStateName: row.workflowStateName,
    releaseId: row.releaseId,
    releaseName: row.releaseName,
    releaseDate: row.releaseDate,
    publicOnRoadmap: row.publicOnRoadmap,
    delegateAppId: row.delegateAppId,
    delegateAppName: row.delegateAppName,
    delegatedBy: row.delegatedBy,
    delegatedAt: row.delegatedAt ? row.delegatedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function selectIssues(db: QueryExecutor, filter: IssueFilter = {}) {
  const conditions = [];
  if (filter.id) conditions.push(eq(issues.id, filter.id));
  if (filter.boardId) conditions.push(eq(issues.boardId, filter.boardId));
  if (filter.teamId) conditions.push(eq(issues.teamId, filter.teamId));
  if (filter.assigneeId) conditions.push(eq(issues.assigneeId, filter.assigneeId));
  if (filter.states && filter.states.length > 0) conditions.push(inArray(issues.state, filter.states));
  if (filter.parentId) conditions.push(eq(issues.parentId, filter.parentId));
  if (filter.cycleId) conditions.push(eq(issues.cycleId, filter.cycleId));
  if (!filter.includeTrashed && !filter.id) conditions.push(isNull(issues.trashedAt));
  if (filter.delegated) conditions.push(isNotNull(issues.delegateAppId));
  if (filter.delegateAppId) conditions.push(eq(issues.delegateAppId, filter.delegateAppId));
  if (filter.extraSql) conditions.push(filter.extraSql);
  if (filter.projectId) {
    conditions.push(
      or(
        eq(issues.projectId, filter.projectId),
        exists(
          db
            .select({ issueId: issueProjects.issueId })
            .from(issueProjects)
            .where(and(eq(issueProjects.issueId, issues.id), eq(issueProjects.projectId, filter.projectId as string))),
        ),
      )!,
    );
  }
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
      assigneeAvatarUrl: users.avatarUrl,
      priority: issues.priority,
      description: issues.description,
      descriptionDocId: issues.descriptionDocId,
      boardId: issues.boardId,
      teamId: issues.teamId,
      teamKey: teams.key,
      teamName: teams.name,
      projectId: issues.projectId,
      projectName: projects.name,
      teamNumber: issues.teamNumber,
      estimate: issues.estimate,
      dueDate: issues.dueDate,
      parentId: issues.parentId,
      completedAt: issues.completedAt,
      canceledAt: issues.canceledAt,
      trashedAt: issues.trashedAt,
      workflowStateId: issues.workflowStateId,
      workflowStateName: workflowStates.name,
      releaseId: issues.releaseId,
      releaseName: releases.name,
      releaseDate: issues.releaseDate,
      publicOnRoadmap: issues.publicOnRoadmap,
      delegateAppId: issues.delegateAppId,
      delegateAppName: oauthApps.name,
      delegatedBy: issues.delegatedBy,
      delegatedAt: issues.delegatedAt,
      createdAt: issues.createdAt,
      updatedAt: issues.updatedAt,
    })
    .from(issues)
    .leftJoin(oauthApps, eq(issues.delegateAppId, oauthApps.id))
    .leftJoin(cycles, eq(issues.cycleId, cycles.id))
    .leftJoin(users, eq(issues.assigneeId, users.id))
    .leftJoin(teams, eq(issues.teamId, teams.id))
    .leftJoin(boards, eq(issues.boardId, boards.id))
    .leftJoin(projects, eq(issues.projectId, projects.id))
    .leftJoin(workflowStates, eq(issues.workflowStateId, workflowStates.id))
    .leftJoin(releases, eq(issues.releaseId, releases.id))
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
  actorId?: string | null;
  /** Parent title, sub-issue counts, and linked PR counts for board cards. */
  cardMeta?: boolean;
};

function childIsDone(state: string, name: string | null): boolean {
  const label = (name || state).toLowerCase();
  if (label.includes("cancel")) return false;
  return state === "Done" || label.includes("done") || label.includes("complete") || label.includes("shipped");
}

/** Extra reads for board cards. Skipped unless the caller asks, so other pages stay on the base query. */
async function attachCardMeta(db: QueryExecutor, rows: BoardIssue[]): Promise<BoardIssue[]> {
  if (rows.length === 0) return rows;
  const ids = rows.map((row) => row.id);
  const titles = new Map(rows.map((row) => [row.id, row.title]));
  const missingParents = [...new Set(rows.flatMap((row) => (row.parentId && !titles.has(row.parentId) ? [row.parentId] : [])))];
  const [parentRows, childRows, prRows] = await Promise.all([
    missingParents.length > 0 ? db.select({ id: issues.id, title: issues.title }).from(issues).where(inArray(issues.id, missingParents)) : Promise.resolve([]),
    db
      .select({ parentId: issues.parentId, state: issues.state, name: workflowStates.name })
      .from(issues)
      .leftJoin(workflowStates, eq(issues.workflowStateId, workflowStates.id))
      .where(and(inArray(issues.parentId, ids), isNull(issues.trashedAt))),
    db
      .select({ issueId: externalLinks.issueId, total: sql<number>`count(*)::int` })
      .from(externalLinks)
      .where(and(inArray(externalLinks.issueId, ids), eq(externalLinks.kind, "pr")))
      .groupBy(externalLinks.issueId),
  ]);
  for (const row of parentRows) titles.set(row.id, row.title);
  const progress = new Map<string, { total: number; done: number }>();
  for (const child of childRows) {
    if (!child.parentId) continue;
    const entry = progress.get(child.parentId) ?? { total: 0, done: 0 };
    entry.total += 1;
    if (childIsDone(child.state, child.name)) entry.done += 1;
    progress.set(child.parentId, entry);
  }
  const prs = new Map(prRows.map((row) => [row.issueId, Number(row.total)]));
  return rows.map((row) => {
    const counts = progress.get(row.id);
    return {
      ...row,
      parentTitle: row.parentId ? (titles.get(row.parentId) ?? null) : null,
      subIssueDone: counts?.done ?? 0,
      subIssueTotal: counts?.total ?? 0,
      prCount: prs.get(row.id) ?? 0,
    };
  });
}

export async function getBoardData(query: BoardQuery = {}): Promise<BoardData> {
  const db = getDb();
  const workspace = await listWorkspace();
  let filter: IssueFilter = {
    boardId: query.boardId,
    teamId: query.teamId,
    projectId: query.projectId,
    assigneeId: query.assigneeId,
    states: query.states,
    cycleId: query.cycleId,
  };
  let viewName: string | null = null;
  if (query.viewId) {
    const [view] = await db.select().from(issueViews).where(eq(issueViews.id, query.viewId)).limit(1);
    if (view) {
      viewName = view.name;
      const filters = normalizeViewFilter(view.filters);
      const hasFilter = (filters.all?.length ?? 0) + (filters.any?.length ?? 0) > 0;
      filter = {
        boardId: view.boardId ?? query.boardId,
        teamId: view.teamId ?? query.teamId,
        projectId: hasFilter ? query.projectId : view.projectId,
        assigneeId: hasFilter ? query.assigneeId : view.assigneeId,
        states: hasFilter ? query.states : view.state ? [view.state] : query.states,
        cycleId: query.cycleId,
        extraSql: hasFilter ? compileViewFilter(filters, query.actorId ?? null) : undefined,
      };
    }
  }
  const [loadedIssues, cycleRows, labelRows, memberRows] = await Promise.all([
    selectIssues(db, filter),
    db.select().from(cycles).orderBy(desc(cycles.createdAt)),
    db
      .select()
      .from(labels)
      .where(
        filter.teamId
          ? and(eq(labels.scope, "issue"), isNull(labels.archivedAt), or(isNull(labels.teamId), eq(labels.teamId, filter.teamId)))
          : and(eq(labels.scope, "issue"), isNull(labels.archivedAt)),
      )
      .orderBy(asc(labels.name)),
    db.select({ id: users.id, name: users.name, email: users.email, role: users.role }).from(users).orderBy(asc(users.email)),
  ]);
  const issueRows = query.cardMeta ? await attachCardMeta(db, loadedIssues) : loadedIssues;
  const cycleItems: CycleItem[] = cycleRows.map((cycle) => ({
    id: cycle.id,
    name: cycle.name,
    startsAt: iso(cycle.startsAt),
    endsAt: iso(cycle.endsAt),
    teamId: cycle.teamId,
    number: cycle.number,
    status: cycle.status,
    autoGenerated: cycle.autoGenerated,
  }));
  const workflow = await resolveWorkflow({ boardId: filter.boardId, projectId: filter.projectId }).catch(() => null);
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
    workflow,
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

export async function getIssueByKey(key: string): Promise<BoardIssue | null> {
  const parsed = parseIssueKey(key);
  if (!parsed) return null;
  const db = getDb();
  const [team] = await db.select({ id: teams.id }).from(teams).where(eq(teams.key, parsed.teamKey)).limit(1);
  if (!parsed.legacy && team) {
    const [row] = await db
      .select({ id: issues.id })
      .from(issues)
      .where(and(eq(issues.teamId, team.id), eq(issues.teamNumber, parsed.number)))
      .limit(1);
    if (row) return getIssueById(row.id);
  }
  if (parsed.legacy || !team) {
    const byNumber = await getIssueByNumber(parsed.number);
    if (byNumber) return byNumber;
  }
  if (team) {
    const [row] = await db
      .select({ id: issues.id })
      .from(issues)
      .where(and(eq(issues.teamId, team.id), eq(issues.teamNumber, parsed.number)))
      .limit(1);
    if (row) return getIssueById(row.id);
  }
  return parsed.legacy ? null : getIssueByNumber(parsed.number);
}

async function teamScale(teamId: string | null | undefined): Promise<"none" | "points" | "fibonacci" | "tshirt" | "linear"> {
  if (!teamId) return "points";
  const [team] = await getDb().select({ estimateScale: teams.estimateScale }).from(teams).where(eq(teams.id, teamId)).limit(1);
  return team?.estimateScale ?? "points";
}

/**
 * Last statement of a team-move transaction. One round trip bumps `teams.issue_seq`
 * and writes `issues.team_number`, so the hot-row lock is not held across earlier work
 * or a follow-up update. CLN keeps team_number aligned with the global issue number.
 */
async function assignTeamNumber(tx: Writer, issueId: string, teamId: string, globalNumber: number): Promise<void> {
  await tx.execute(sql`
    WITH bumped AS (
      UPDATE teams
      SET issue_seq = CASE
        WHEN key = ${ISSUE_KEY_PREFIX} THEN GREATEST(issue_seq, ${globalNumber})
        ELSE issue_seq + 1
      END
      WHERE id = ${teamId}
      RETURNING issue_seq, key
    )
    UPDATE issues
    SET team_number = (
      SELECT CASE WHEN key = ${ISSUE_KEY_PREFIX} THEN ${globalNumber} ELSE issue_seq END
      FROM bumped
    )
    WHERE id = ${issueId}
      AND EXISTS (SELECT 1 FROM bumped)
  `);
}

type NewIssueRow = { id: string };

/**
 * One statement allocates `teams.issue_seq`, inserts the issue with `team_number`,
 * and writes project, label, and activity rows. The team row lock is held only for
 * that statement (until commit), not across extra round trips.
 * CLN keeps team_number equal to the global issue number; other teams use issue_seq.
 * `completedAt` is bound as an ISO string. Drizzle's postgres.js adapter replaces the
 * timestamptz serializer with a passthrough, so a Date parameter reaches Buffer.byteLength and throws.
 */
async function insertIssueWithTeamNumber(
  tx: Writer,
  input: {
    title: string;
    description: string;
    descriptionDocId: string;
    state: WorkflowState;
    activityState: WorkflowState;
    priority: string;
    rank: string;
    cycleId: string | null;
    assigneeId: string | null;
    points: number | null;
    estimate: string | null;
    dueDate: string | null;
    parentId: string | null;
    completedAt: Date | null;
    createdBy: string | null;
    actorId: string | null;
    source: string | null;
    externalKey: string | null;
    boardId: string | null;
    teamId: string;
    projectId: string | null;
    workflowStateId: string | null;
    labelIds: string[];
  },
): Promise<NewIssueRow | null> {
  const labelCte = input.labelIds.length
    ? sql`labeled AS (
        INSERT INTO issue_labels (issue_id, label_id)
        SELECT inserted.id, label_id
        FROM inserted
        CROSS JOIN unnest(ARRAY[${sql.join(
          input.labelIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )}]) AS labels(label_id)
        RETURNING issue_id
      ),`
    : sql``;
  const created = JSON.stringify({ title: input.title, state: input.activityState });
  const rows = asRows<NewIssueRow>(await tx.execute(sql`
    WITH seq AS (
      SELECT nextval(pg_get_serial_sequence('issues', 'number'))::integer AS n
    ),
    bumped AS (
      UPDATE teams
      SET issue_seq = CASE
        WHEN key = ${ISSUE_KEY_PREFIX} THEN GREATEST(issue_seq, (SELECT n FROM seq))
        ELSE issue_seq + 1
      END
      WHERE id = ${input.teamId}
      RETURNING issue_seq, key
    ),
    inserted AS (
      INSERT INTO issues (
        number, title, description, description_doc_id, state, priority, rank,
        cycle_id, assignee_id, points, estimate, due_date, parent_id, completed_at,
        created_by, source, external_key, board_id, team_id, project_id, team_number, workflow_state_id
      )
      SELECT
        seq.n,
        ${input.title},
        ${input.description},
        ${input.descriptionDocId}::uuid,
        ${input.state}::workflow_state,
        ${input.priority},
        ${input.rank},
        ${input.cycleId}::uuid,
        ${input.assigneeId}::uuid,
        ${input.points},
        ${input.estimate}::numeric,
        ${input.dueDate}::date,
        ${input.parentId}::uuid,
        ${iso(input.completedAt)}::timestamptz,
        ${input.createdBy}::uuid,
        ${input.source},
        ${input.externalKey},
        ${input.boardId}::uuid,
        ${input.teamId}::uuid,
        ${input.projectId}::uuid,
        CASE WHEN bumped.key = ${ISSUE_KEY_PREFIX} THEN seq.n ELSE bumped.issue_seq END,
        ${input.workflowStateId}::uuid
      FROM seq
      CROSS JOIN bumped
      RETURNING id
    ),
    ${labelCte}
    linked AS (
      INSERT INTO issue_projects (issue_id, project_id, is_primary)
      SELECT inserted.id, ${input.projectId}::uuid, true
      FROM inserted
      WHERE ${input.projectId}::uuid IS NOT NULL
      RETURNING issue_id
    )
    INSERT INTO issue_activity (issue_id, actor_id, type, to_value)
    SELECT inserted.id, ${input.actorId}::uuid, 'created', ${created}::jsonb
    FROM inserted
    RETURNING issue_id AS id
  `));
  return rows[0] ?? null;
}

export async function createIssue(input: {
  title: string;
  state?: WorkflowState;
  rank?: string;
  cycleId?: string | null;
  assigneeId?: string | null;
  points?: number | null;
  estimate?: number | null;
  priority?: string | null;
  description?: string;
  labelIds?: string[];
  createdBy?: string | null;
  actorId?: string | null;
  source?: string | null;
  externalKey?: string | null;
  boardId?: string | null;
  teamId?: string | null;
  projectId?: string | null;
  dueDate?: string | null;
  parentId?: string | null;
  workflowStateId?: string | null;
}): Promise<BoardIssue> {
  const db = getDb();
  const state = input.state && WORKFLOW_STATES.includes(input.state) ? input.state : "Backlog";
  const rank = input.rank ?? (await nextRankForState(state));
  const placement = await defaultPlacement();
  const boardId = input.boardId === undefined ? placement.boardId : input.boardId;
  const teamId = input.teamId === undefined ? placement.teamId : input.teamId;
  const estimate = input.estimate !== undefined ? input.estimate : input.points !== undefined ? input.points : null;
  if (estimate != null) assertEstimate(await teamScale(teamId), estimate);
  const workflow = await resolveWorkflow({ boardId, projectId: input.projectId ?? null });
  const requested = input.workflowStateId ? workflow?.states.find((item) => item.id === input.workflowStateId) ?? null : null;
  const workflowState = requested ?? (workflow ? pickStateForLegacy(workflow.states, state) : null);
  const storedState = workflowState ? categoryToLegacyState(workflowState.category) : state;
  const issueId = await db.transaction(async (tx) => {
    const [doc] = await tx
      .insert(docs)
      .values({
        kind: "issue_description",
        title: input.title,
        rank: "a0",
        createdBy: input.createdBy ?? null,
        ownerId: input.createdBy ?? null,
      })
      .returning({ id: docs.id });
    if (!doc) throw new Error("Failed to create the issue description");
    const issueValues = {
      title: input.title,
      descriptionDocId: doc.id,
      state: storedState,
      rank,
      cycleId: input.cycleId ?? null,
      assigneeId: input.assigneeId ?? null,
      points: pointsForEstimate(estimate),
      estimate: estimate == null ? null : String(estimate),
      priority: input.priority || "none",
      description: input.description ?? "",
      dueDate: input.dueDate ?? null,
      parentId: input.parentId ?? null,
      completedAt: storedState === "Done" ? new Date() : null,
      createdBy: input.createdBy ?? null,
      source: input.source ?? null,
      externalKey: input.externalKey ?? null,
      boardId,
      teamId,
      projectId: input.projectId ?? null,
      workflowStateId: workflowState?.id ?? null,
    };
    const issue = teamId
      ? await insertIssueWithTeamNumber(tx, {
          ...issueValues,
          teamId,
          state: storedState,
          activityState: state,
          actorId: input.actorId ?? input.createdBy ?? null,
          labelIds: input.labelIds ?? [],
        })
      : (
          await tx
            .insert(issues)
            .values(issueValues)
            .returning({ id: issues.id, number: issues.number })
        )[0];
    if (!issue) throw new Error("Failed to create the issue");
    if (!teamId) {
      if (input.projectId) {
        await tx.insert(issueProjects).values({ issueId: issue.id, projectId: input.projectId, isPrimary: true });
      }
      if (input.labelIds && input.labelIds.length > 0) {
        await tx.insert(issueLabels).values(input.labelIds.map((labelId) => ({ issueId: issue.id, labelId })));
      }
      await recordIssueActivity(tx, {
        issueId: issue.id,
        actorId: input.actorId ?? input.createdBy,
        type: "created",
        toValue: { title: input.title, state },
      });
    }
    return issue.id;
  });
  await notifyIssue(issueId);
  if (input.description?.includes("@")) {
    await emitMentionScan({ issueId, body: input.description, actorId: input.actorId ?? input.createdBy ?? null, source: "description" });
  }
  const created = await getIssueById(issueId);
  if (!created) throw new Error("Failed to load the new issue");
  noteUsageSoon("issues_created", input.createdBy ?? input.actorId ?? null);
  return created;
}

export async function updateIssue(input: {
  id: string;
  actorId?: string | null;
  title?: string;
  state?: WorkflowState;
  cycleId?: string | null;
  assigneeId?: string | null;
  points?: number | null;
  estimate?: number | null;
  priority?: string | null;
  description?: string;
  rank?: string;
  boardId?: string | null;
  teamId?: string | null;
  projectId?: string | null;
  dueDate?: string | null;
  parentId?: string | null;
}): Promise<BoardIssue | null> {
  const db = getDb();
  const [existing] = await db.select().from(issues).where(eq(issues.id, input.id)).limit(1);
  if (!existing) return null;
  if (input.parentId) {
    const chain = await db.select({ id: issues.id, parentId: issues.parentId }).from(issues);
    if (wouldParentCycle(new Map(chain.map((row) => [row.id, row.parentId])), input.id, input.parentId)) {
      throw new Error("That parent would create a cycle.");
    }
  }
  const patch: Partial<typeof issues.$inferInsert> = { updatedAt: new Date() };
  const events: { type: "title" | "description" | "state" | "priority" | "assignee" | "estimate" | "due_date" | "parent" | "cycle" | "team" | "project_added" | "project_removed"; fromValue?: unknown; toValue?: unknown }[] = [];
  if (input.title !== undefined && input.title !== existing.title) {
    patch.title = input.title;
    events.push({ type: "title", fromValue: { value: existing.title }, toValue: { value: input.title } });
  }
  if (input.description !== undefined && input.description !== existing.description) {
    patch.description = input.description;
    events.push({ type: "description", fromValue: { value: existing.description }, toValue: { value: input.description } });
  }
  if (input.state !== undefined && input.state !== existing.state) {
    await transitionIssue({ id: input.id, state: input.state, actorId: input.actorId, enforce: true });
  }
  if (input.priority !== undefined && (input.priority || "none") !== existing.priority) {
    patch.priority = input.priority || "none";
    events.push({ type: "priority", fromValue: { value: existing.priority }, toValue: { value: patch.priority } });
  }
  if (input.assigneeId !== undefined && input.assigneeId !== existing.assigneeId) {
    patch.assigneeId = input.assigneeId;
    events.push({ type: "assignee", fromValue: { id: existing.assigneeId }, toValue: { id: input.assigneeId } });
  }
  if (input.estimate !== undefined || input.points !== undefined) {
    const next = input.estimate !== undefined ? input.estimate : input.points !== undefined ? input.points : null;
    const current = asNumber(existing.estimate) ?? existing.points;
    if (next !== current) {
      const teamId = input.teamId !== undefined ? input.teamId : existing.teamId;
      assertEstimate(await teamScale(teamId), next ?? null);
      patch.estimate = next == null ? null : String(next);
      patch.points = pointsForEstimate(next ?? null);
      events.push({ type: "estimate", fromValue: { value: current }, toValue: { value: next } });
    }
  }
  if (input.dueDate !== undefined && input.dueDate !== existing.dueDate) {
    patch.dueDate = input.dueDate;
    events.push({ type: "due_date", fromValue: { value: existing.dueDate }, toValue: { value: input.dueDate } });
  }
  if (input.parentId !== undefined && input.parentId !== existing.parentId) {
    patch.parentId = input.parentId;
    events.push({ type: "parent", fromValue: { id: existing.parentId }, toValue: { id: input.parentId } });
  }
  if (input.cycleId !== undefined && input.cycleId !== existing.cycleId) {
    if (input.cycleId) await assertCanAssignCycle(input.teamId !== undefined ? input.teamId : existing.teamId, input.cycleId);
    patch.cycleId = input.cycleId;
    events.push({ type: "cycle", fromValue: { id: existing.cycleId }, toValue: { id: input.cycleId } });
  }
  if (input.rank !== undefined) patch.rank = input.rank;
  if (input.boardId !== undefined) patch.boardId = input.boardId;
  if (input.teamId !== undefined && input.teamId !== existing.teamId) {
    patch.teamId = input.teamId;
    // Clear first so the unique (team_id, team_number) index cannot collide before the new number is allocated.
    patch.teamNumber = null;
    events.push({ type: "team", fromValue: { id: existing.teamId }, toValue: { id: input.teamId } });
  }
  if (input.projectId !== undefined && input.projectId !== existing.projectId) {
    patch.projectId = input.projectId;
    if (existing.projectId) events.push({ type: "project_removed", fromValue: { id: existing.projectId } });
    if (input.projectId) events.push({ type: "project_added", toValue: { id: input.projectId } });
  }
  await db.transaction(async (tx) => {
    await tx.update(issues).set(patch).where(eq(issues.id, input.id));
    if (input.projectId !== undefined && input.projectId !== existing.projectId) {
      if (existing.projectId) {
        await tx.delete(issueProjects).where(and(eq(issueProjects.issueId, input.id), eq(issueProjects.projectId, existing.projectId), eq(issueProjects.isPrimary, true)));
      }
      if (input.projectId) {
        await tx.update(issueProjects).set({ isPrimary: false }).where(eq(issueProjects.issueId, input.id));
        await tx
          .insert(issueProjects)
          .values({ issueId: input.id, projectId: input.projectId, isPrimary: true })
          .onConflictDoUpdate({ target: [issueProjects.issueId, issueProjects.projectId], set: { isPrimary: true } });
      }
    }
    if (input.title !== undefined && existing.descriptionDocId) {
      await tx.update(docs).set({ title: input.title, updatedAt: new Date() }).where(eq(docs.id, existing.descriptionDocId));
    }
    for (const event of events) {
      await recordIssueActivity(tx, { issueId: input.id, actorId: input.actorId, type: event.type, fromValue: event.fromValue, toValue: event.toValue });
    }
    if (input.teamId && input.teamId !== existing.teamId) await assignTeamNumber(tx, input.id, input.teamId, existing.number);
  });
  if (events.length > 0 || input.teamId !== undefined) await notifyIssue(input.id);
  const loaded = await getIssueById(input.id);
  if (loaded && events.length > 0) {
    const assignment = events.some((event) => event.type === "assignee");
    const due = events.some((event) => event.type === "due_date");
    const other = events.some((event) => event.type !== "assignee" && event.type !== "due_date");
    if (assignment) {
      await notifyIssueAudience({ issueId: loaded.id, actorId: input.actorId, type: "assignment", title: `Assigned · ${loaded.title}` }).catch(() => undefined);
    }
    if (due) {
      await notifyIssueAudience({
        issueId: loaded.id,
        actorId: input.actorId,
        type: "due_date",
        title: loaded.dueDate ? `Due ${loaded.dueDate} · ${loaded.title}` : `Due date cleared · ${loaded.title}`,
        onlyUserIds: loaded.assigneeId ? [loaded.assigneeId] : [],
        isPriority: true,
      }).catch(() => undefined);
    }
    if (other) {
      await notifyIssueAudience({ issueId: loaded.id, actorId: input.actorId, type: "team_update", title: `Updated · ${loaded.title}` }).catch(() => undefined);
    }
  }
  if (loaded && input.description !== undefined && events.some((event) => event.type === "description")) {
    await emitMentionScan({ issueId: loaded.id, body: input.description, actorId: input.actorId ?? null, source: "description" });
  }
  if (loaded) await emitIssueMutation(loaded.id, "user");
  if (events.length > 0) noteUsageSoon("issues_updated", input.actorId ?? null);
  return loaded;
}

export async function listIssues(filter: IssueFilter = {}): Promise<BoardIssue[]> {
  return selectIssues(getDb(), filter);
}

export async function moveIssue(input: {
  id: string;
  state?: WorkflowState;
  toStateId?: string | null;
  releaseDate?: string | null;
  beforeId: string | null;
  afterId: string | null;
  actorId?: string | null;
}): Promise<BoardIssue | null> {
  const db = getDb();
  const before = input.beforeId ? await db.select({ rank: issues.rank }).from(issues).where(eq(issues.id, input.beforeId)).limit(1) : [];
  const after = input.afterId ? await db.select({ rank: issues.rank }).from(issues).where(eq(issues.id, input.afterId)).limit(1) : [];
  const rank = generateKeyBetween(before[0]?.rank ?? null, after[0]?.rank ?? null);
  if (input.toStateId || input.state) {
    return transitionIssue({ id: input.id, toStateId: input.toStateId, state: input.state, rank, releaseDate: input.releaseDate, actorId: input.actorId, enforce: true });
  }
  return updateIssue({ id: input.id, rank, actorId: input.actorId });
}

async function linkedProjectIds(issueId: string, primary: string | null): Promise<string[]> {
  const links = await getDb().select({ projectId: issueProjects.projectId }).from(issueProjects).where(eq(issueProjects.issueId, issueId));
  return [...new Set([primary, ...links.map((link) => link.projectId)].filter((id): id is string => Boolean(id)))];
}

export async function transitionIssue(input: {
  id: string;
  toStateId?: string | null;
  state?: WorkflowState;
  actorId?: string | null;
  rank?: string;
  releaseDate?: string | null;
  enforce?: boolean;
  origin?: IssueMutationOrigin;
}): Promise<BoardIssue | null> {
  const enforce = input.enforce !== false;
  const db = getDb();
  const [existing] = await db.select().from(issues).where(eq(issues.id, input.id)).limit(1);
  if (!existing) return null;
  const workflow = await resolveWorkflow({ boardId: existing.boardId, projectId: existing.projectId });
  const target = input.toStateId
    ? workflow?.states.find((state) => state.id === input.toStateId) ?? null
    : input.state && workflow
      ? pickStateForLegacy(workflow.states, input.state)
      : null;
  if (!target) {
    if (input.state && input.state !== existing.state) {
      if (enforce && workflow) throw new Error("That status is not on this workflow.");
      if (!workflow) {
        await db.update(issues).set({ state: input.state, rank: input.rank ?? existing.rank, completedAt: input.state === "Done" ? existing.completedAt ?? new Date() : null, canceledAt: null, updatedAt: new Date() }).where(eq(issues.id, input.id));
        await recordIssueActivity(db, { issueId: input.id, actorId: input.actorId, type: "state", fromValue: { value: existing.state }, toValue: { value: input.state } });
        await notifyIssue(input.id);
        await notifyIssueAudience({ issueId: input.id, actorId: input.actorId, type: "status_change", title: `Status changed to ${input.state}` }).catch(() => undefined);
        await emitIssueMutation(input.id, input.origin ?? "user");
        const { refreshReleaseGatesForIssue } = await import("./release-gate.js");
        await refreshReleaseGatesForIssue(input.id);
      } else if (!enforce) {
        console.warn(`Skipped transition for issue ${input.id}: no status matches ${input.state}`);
      }
    } else if (input.rank && input.rank !== existing.rank) {
      await db.update(issues).set({ rank: input.rank, updatedAt: new Date() }).where(eq(issues.id, input.id));
    }
    return getIssueById(input.id);
  }
  const fromId = existing.workflowStateId;
  const same = fromId === target.id;
  if (!same && workflow && !canMoveToState(workflow.states, workflow.transitions, fromId, target.id)) {
    if (enforce) throw new Error(`Cannot move this issue to ${target.name}.`);
    console.warn(`Skipped illegal transition for issue ${input.id} to ${target.name}`);
    return getIssueById(input.id);
  }
  const edge = workflow?.transitions.find((item) => item.fromStateId === fromId && item.toStateId === target.id);
  if (!same && edge?.requiresReleaseDate && input.releaseDate === undefined && !existing.releaseDate) {
    if (enforce) throw new Error("This status needs a release date.");
  }
  const legacy = categoryToLegacyState(target.category);
  const previousCategory = fromId
    ? workflow?.states.find((state) => state.id === fromId)?.category ?? LEGACY_STATE_TO_CATEGORY[existing.state]
    : LEGACY_STATE_TO_CATEGORY[existing.state];
  const completedAt = target.category === "completed" ? existing.completedAt ?? new Date() : target.category === "canceled" ? null : null;
  const canceledAt = target.category === "canceled" ? existing.canceledAt ?? new Date() : null;
  await db
    .update(issues)
    .set({
      workflowStateId: target.id,
      state: legacy,
      rank: input.rank ?? existing.rank,
      releaseDate: input.releaseDate !== undefined ? input.releaseDate : existing.releaseDate,
      completedAt,
      canceledAt,
      updatedAt: new Date(),
    })
    .where(eq(issues.id, input.id));
  if (!same || legacy !== existing.state) {
    await recordIssueActivity(db, {
      issueId: input.id,
      actorId: input.actorId,
      type: "state",
      fromValue: { value: existing.state, stateId: fromId },
      toValue: { value: legacy, stateId: target.id, name: target.name },
    });
  }
  const projectIds = await linkedProjectIds(input.id, existing.projectId);
  if (target.category === "started" && previousCategory !== "started") await bumpProjectStats(projectIds, "started");
  if (target.category === "completed" && previousCategory !== "completed") await bumpProjectStats(projectIds, "completed");
  if (target.category === "started" && previousCategory !== "started") await autoAddStarted(input.id);
  if (!same || legacy !== existing.state) {
    await notifyIssue(input.id);
    await notifyIssueAudience({ issueId: input.id, actorId: input.actorId, type: "status_change", title: `Status changed to ${target.name}` }).catch(() => undefined);
    await emitIssueMutation(input.id, input.origin ?? "user");
    const { refreshReleaseGatesForIssue } = await import("./release-gate.js");
    await refreshReleaseGatesForIssue(input.id);
  }
  return getIssueById(input.id);
}

/** External writers (GitHub) map onto the workflow and skip the write when the transition is illegal. */
export async function applyExternalStateTransition(id: string, state: WorkflowState, actorId?: string | null): Promise<BoardIssue | null> {
  const before = await getIssueById(id);
  if (!before) return null;
  const after = await transitionIssue({ id, state, actorId, enforce: false, origin: "github" });
  if (!after || after.state === before.state) return null;
  return after;
}

export async function setIssueLabels(issueId: string, labelIds: string[], actorId?: string | null): Promise<BoardIssue | null> {
  const unique = [...new Set(labelIds)];
  let changed = false;
  await getDb().transaction(async (tx) => {
    const current = await tx
      .select({ id: labels.id, name: labels.name })
      .from(issueLabels)
      .innerJoin(labels, eq(issueLabels.labelId, labels.id))
      .where(eq(issueLabels.issueId, issueId));
    const nextRows = unique.length === 0 ? [] : await tx.select({ id: labels.id, name: labels.name }).from(labels).where(inArray(labels.id, unique));
    const currentIds = new Set(current.map((row) => row.id));
    const nextIds = new Set(nextRows.map((row) => row.id));
    await tx.delete(issueLabels).where(eq(issueLabels.issueId, issueId));
    if (nextRows.length > 0) await tx.insert(issueLabels).values(nextRows.map((row) => ({ issueId, labelId: row.id })));
    await tx.update(issues).set({ updatedAt: new Date() }).where(eq(issues.id, issueId));
    for (const row of current) {
      if (nextIds.has(row.id)) continue;
      changed = true;
      await recordIssueActivity(tx, { issueId, actorId, type: "label_removed", fromValue: { id: row.id, name: row.name }, toValue: null });
    }
    for (const row of nextRows) {
      if (currentIds.has(row.id)) continue;
      changed = true;
      await recordIssueActivity(tx, { issueId, actorId, type: "label_added", fromValue: null, toValue: { id: row.id, name: row.name } });
    }
  });
  if (changed) await notifyIssue(issueId);
  return getIssueById(issueId);
}

export type IssueProjectLink = {
  projectId: string;
  name: string;
  milestoneId: string | null;
  isPrimary: boolean;
};

export async function listIssueProjectLinks(issueId: string): Promise<IssueProjectLink[]> {
  return getDb()
    .select({
      projectId: issueProjects.projectId,
      name: projects.name,
      milestoneId: issueProjects.milestoneId,
      isPrimary: issueProjects.isPrimary,
    })
    .from(issueProjects)
    .innerJoin(projects, eq(issueProjects.projectId, projects.id))
    .where(eq(issueProjects.issueId, issueId))
    .orderBy(desc(issueProjects.isPrimary), asc(projects.name));
}

export async function setIssueProjects(
  issueId: string,
  links: { projectId: string; milestoneId?: string | null; isPrimary?: boolean }[],
  actorId?: string | null,
): Promise<BoardIssue | null> {
  const deduped = new Map<string, { projectId: string; milestoneId: string | null; isPrimary: boolean }>();
  for (const link of links) deduped.set(link.projectId, { projectId: link.projectId, milestoneId: link.milestoneId ?? null, isPrimary: Boolean(link.isPrimary) });
  const list = [...deduped.values()];
  if (list.length > 0 && !list.some((link) => link.isPrimary)) list[0]!.isPrimary = true;
  let primarySeen = false;
  for (const link of list) {
    if (!link.isPrimary || primarySeen) link.isPrimary = false;
    else primarySeen = true;
  }
  const primary = list.find((link) => link.isPrimary) ?? null;
  await getDb().transaction(async (tx) => {
    const current = await tx
      .select({ projectId: issueProjects.projectId, name: projects.name })
      .from(issueProjects)
      .innerJoin(projects, eq(issueProjects.projectId, projects.id))
      .where(eq(issueProjects.issueId, issueId));
    const ids = list.map((link) => link.projectId);
    const named = ids.length === 0 ? [] : await tx.select({ id: projects.id, name: projects.name }).from(projects).where(inArray(projects.id, ids));
    if (named.length !== ids.length) throw new Error("Project not found.");
    const nameOf = new Map(named.map((row) => [row.id, row.name]));
    const currentIds = new Set(current.map((row) => row.projectId));
    const nextIds = new Set(ids);
    await tx.delete(issueProjects).where(eq(issueProjects.issueId, issueId));
    if (list.length > 0) {
      await tx.insert(issueProjects).values(list.map((link) => ({ issueId, projectId: link.projectId, milestoneId: link.milestoneId, isPrimary: link.isPrimary })));
    }
    await tx.update(issues).set({ projectId: primary?.projectId ?? null, updatedAt: new Date() }).where(eq(issues.id, issueId));
    for (const row of current) {
      if (nextIds.has(row.projectId)) continue;
      await recordIssueActivity(tx, { issueId, actorId, type: "project_removed", fromValue: { id: row.projectId, name: row.name }, toValue: null });
    }
    for (const link of list) {
      if (currentIds.has(link.projectId)) continue;
      await recordIssueActivity(tx, { issueId, actorId, type: "project_added", fromValue: null, toValue: { id: link.projectId, name: nameOf.get(link.projectId) ?? "", primary: link.isPrimary } });
    }
  });
  await notifyIssue(issueId);
  return getIssueById(issueId);
}

export async function setIssueParent(issueId: string, parentId: string | null, actorId?: string | null): Promise<BoardIssue | null> {
  return updateIssue({ id: issueId, parentId, actorId });
}

export async function setIssueTrashed(issueId: string, trashed: boolean): Promise<BoardIssue | null> {
  await getDb().update(issues).set({ trashedAt: trashed ? new Date() : null, updatedAt: new Date() }).where(eq(issues.id, issueId));
  await notifyIssue(issueId);
  return getIssueById(issueId);
}

export async function listSubIssues(parentId: string): Promise<BoardIssue[]> {
  return selectIssues(getDb(), { parentId });
}

export type IssueOption = { id: string; key: string; title: string; state: WorkflowState };

export async function searchIssueOptions(query: string, excludeId?: string): Promise<IssueOption[]> {
  const q = query.trim();
  const parsed = q ? parseIssueKey(q) : null;
  if (parsed) {
    const hit = await getIssueByKey(`${parsed.teamKey}-${parsed.number}`);
    if (hit && hit.id !== excludeId && !hit.trashedAt) return [{ id: hit.id, key: displayIssueKey(hit), title: hit.title, state: hit.state }];
  }
  const conditions = [isNull(issues.trashedAt)];
  if (q) conditions.push(ilike(issues.title, `%${q.replace(/[\\%_]/g, "")}%`));
  if (excludeId) conditions.push(ne(issues.id, excludeId));
  const rows = await getDb().select({ id: issues.id }).from(issues).where(and(...conditions)).orderBy(desc(issues.number)).limit(20);
  const options: IssueOption[] = [];
  for (const row of rows) {
    const issue = await getIssueById(row.id);
    if (!issue || issue.id === excludeId) continue;
    options.push({ id: issue.id, key: displayIssueKey(issue), title: issue.title, state: issue.state });
  }
  return options;
}

export async function listCycles(): Promise<CycleItem[]> {
  const rows = await getDb().select().from(cycles).orderBy(desc(cycles.createdAt));
  return rows.map((cycle) => ({
    id: cycle.id,
    name: cycle.name,
    startsAt: iso(cycle.startsAt),
    endsAt: iso(cycle.endsAt),
    teamId: cycle.teamId,
    number: cycle.number,
    status: cycle.status,
    autoGenerated: cycle.autoGenerated,
  }));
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
  return {
    id: cycle.id,
    name: cycle.name,
    startsAt: iso(cycle.startsAt),
    endsAt: iso(cycle.endsAt),
    teamId: cycle.teamId,
    number: cycle.number,
    status: cycle.status,
    autoGenerated: cycle.autoGenerated,
  };
}

export async function findIssueByExternalKey(externalKey: string): Promise<BoardIssue | null> {
  const db = getDb();
  const rows = await db.select({ id: issues.id }).from(issues).where(eq(issues.externalKey, externalKey)).limit(1);
  if (!rows[0]) return null;
  return getIssueById(rows[0].id);
}

export { createLabel, ensureLabel } from "./labels.js";
