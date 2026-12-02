import type { SprintStatus } from "@cline/config/constants";
import { SPRINT_STATUSES } from "@cline/config/constants";
import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { getDb } from "../client.js";
import { issues } from "../schema/issues.js";
import { sprints } from "../schema/sprints.js";
import { notifyIssue, recordIssueActivity } from "./issue-activity.js";

export type SprintRecord = {
  id: string;
  teamId: string | null;
  boardId: string | null;
  name: string;
  goal: string;
  startsAt: string | null;
  endsAt: string | null;
  status: SprintStatus;
  completedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  issueCount: number;
  openCount: number;
};

function toSprint(row: typeof sprints.$inferSelect, issueCount = 0, openCount = 0): SprintRecord {
  return {
    id: row.id,
    teamId: row.teamId,
    boardId: row.boardId,
    name: row.name,
    goal: row.goal,
    startsAt: row.startsAt ? row.startsAt.toISOString() : null,
    endsAt: row.endsAt ? row.endsAt.toISOString() : null,
    status: row.status,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    issueCount,
    openCount,
  };
}

async function countsFor(sprintIds: string[]): Promise<Map<string, { total: number; open: number }>> {
  const map = new Map<string, { total: number; open: number }>();
  if (sprintIds.length === 0) return map;
  const rows = await getDb().select({ id: issues.id, sprintId: issues.sprintId, state: issues.state }).from(issues).where(and(isNull(issues.trashedAt)));
  for (const row of rows) {
    if (!row.sprintId || !sprintIds.includes(row.sprintId)) continue;
    const tally = map.get(row.sprintId) ?? { total: 0, open: 0 };
    tally.total += 1;
    if (row.state !== "Done") tally.open += 1;
    map.set(row.sprintId, tally);
  }
  return map;
}

export async function listSprints(filter: { teamId?: string | null; boardId?: string | null } = {}): Promise<SprintRecord[]> {
  const conditions = [];
  if (filter.teamId) conditions.push(eq(sprints.teamId, filter.teamId));
  if (filter.boardId) conditions.push(eq(sprints.boardId, filter.boardId));
  const rows = await getDb()
    .select()
    .from(sprints)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(sprints.createdAt));
  const tallies = await countsFor(rows.map((row) => row.id));
  return rows.map((row) => {
    const tally = tallies.get(row.id);
    return toSprint(row, tally?.total ?? 0, tally?.open ?? 0);
  });
}

export async function getSprint(id: string): Promise<SprintRecord | null> {
  const [row] = await getDb().select().from(sprints).where(eq(sprints.id, id)).limit(1);
  if (!row) return null;
  const tallies = await countsFor([row.id]);
  const tally = tallies.get(row.id);
  return toSprint(row, tally?.total ?? 0, tally?.open ?? 0);
}

export async function createSprint(input: {
  name: string;
  teamId?: string | null;
  boardId?: string | null;
  goal?: string;
  startsAt?: string | null;
  endsAt?: string | null;
  createdBy?: string | null;
}): Promise<SprintRecord> {
  const name = input.name.trim();
  if (!name) throw new Error("A sprint needs a name.");
  const [row] = await getDb()
    .insert(sprints)
    .values({
      name,
      teamId: input.teamId ?? null,
      boardId: input.boardId ?? null,
      goal: input.goal?.trim() ?? "",
      startsAt: input.startsAt ? new Date(input.startsAt) : null,
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
      createdBy: input.createdBy ?? null,
      status: "planned",
    })
    .returning();
  if (!row) throw new Error("Failed to create the sprint");
  return toSprint(row);
}

export async function updateSprint(input: {
  id: string;
  name?: string;
  goal?: string;
  startsAt?: string | null;
  endsAt?: string | null;
  status?: SprintStatus;
}): Promise<SprintRecord> {
  if (input.status === "active") return startSprint(input.id);
  if (input.status === "completed") return completeSprint({ id: input.id, carry: "backlog" });
  const patch: Partial<typeof sprints.$inferInsert> = {};
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new Error("A sprint needs a name.");
    patch.name = name;
  }
  if (input.goal !== undefined) patch.goal = input.goal;
  if (input.startsAt !== undefined) patch.startsAt = input.startsAt ? new Date(input.startsAt) : null;
  if (input.endsAt !== undefined) patch.endsAt = input.endsAt ? new Date(input.endsAt) : null;
  if (input.status !== undefined) {
    if (!SPRINT_STATUSES.includes(input.status)) throw new Error("Unknown sprint status.");
    patch.status = input.status;
  }
  if (Object.keys(patch).length > 0) await getDb().update(sprints).set(patch).where(eq(sprints.id, input.id));
  const loaded = await getSprint(input.id);
  if (!loaded) throw new Error("Sprint not found.");
  return loaded;
}

async function activeSibling(sprint: typeof sprints.$inferSelect) {
  const scope = sprint.boardId
    ? and(eq(sprints.status, "active"), eq(sprints.boardId, sprint.boardId))
    : and(eq(sprints.status, "active"), eq(sprints.teamId, sprint.teamId ?? ""), isNull(sprints.boardId));
  const rows = await getDb().select({ id: sprints.id }).from(sprints).where(scope);
  return rows.find((row) => row.id !== sprint.id) ?? null;
}

export async function startSprint(id: string): Promise<SprintRecord> {
  const [sprint] = await getDb().select().from(sprints).where(eq(sprints.id, id)).limit(1);
  if (!sprint) throw new Error("Sprint not found.");
  if (sprint.status === "completed") throw new Error("A completed sprint cannot be restarted.");
  const other = await activeSibling(sprint);
  if (other) throw new Error("This team already has an active sprint.");
  await getDb()
    .update(sprints)
    .set({ status: "active", startsAt: sprint.startsAt ?? new Date() })
    .where(eq(sprints.id, id));
  const loaded = await getSprint(id);
  if (!loaded) throw new Error("Sprint not found.");
  return loaded;
}

export async function completeSprint(input: { id: string; carry: "backlog" | "next"; actorId?: string | null }): Promise<SprintRecord> {
  const db = getDb();
  const [sprint] = await db.select().from(sprints).where(eq(sprints.id, input.id)).limit(1);
  if (!sprint) throw new Error("Sprint not found.");
  if (sprint.status === "completed") {
    const loaded = await getSprint(sprint.id);
    if (!loaded) throw new Error("Sprint not found.");
    return loaded;
  }
  const open = await db
    .select({ id: issues.id })
    .from(issues)
    .where(and(eq(issues.sprintId, sprint.id), ne(issues.state, "Done"), isNull(issues.trashedAt)));
  let nextSprintId: string | null = null;
  if (input.carry === "next" && open.length > 0) {
    const planned = await db
      .select()
      .from(sprints)
      .where(
        and(
          eq(sprints.status, "planned"),
          sprint.teamId ? eq(sprints.teamId, sprint.teamId) : isNull(sprints.teamId),
          sprint.boardId ? eq(sprints.boardId, sprint.boardId) : isNull(sprints.boardId),
        ),
      )
      .orderBy(asc(sprints.startsAt), asc(sprints.createdAt));
    const next = planned.find((item) => item.id !== sprint.id);
    if (!next) throw new Error("Create the next sprint before carrying unfinished issues forward.");
    nextSprintId = next.id;
  }
  await db.update(sprints).set({ status: "completed", completedAt: new Date() }).where(eq(sprints.id, sprint.id));
  for (const issue of open) {
    await db.update(issues).set({ sprintId: nextSprintId, updatedAt: new Date() }).where(eq(issues.id, issue.id));
    await recordIssueActivity(db, {
      issueId: issue.id,
      actorId: input.actorId,
      type: "sprint",
      fromValue: { id: sprint.id },
      toValue: { id: nextSprintId },
    });
    await notifyIssue(issue.id);
  }
  const loaded = await getSprint(sprint.id);
  if (!loaded) throw new Error("Sprint not found.");
  return loaded;
}

export async function setIssueSprint(issueId: string, sprintId: string | null, actorId?: string | null): Promise<void> {
  const db = getDb();
  const [issue] = await db.select({ sprintId: issues.sprintId }).from(issues).where(eq(issues.id, issueId)).limit(1);
  if (!issue) throw new Error("Issue not found.");
  if (sprintId) {
    const [sprint] = await db.select().from(sprints).where(eq(sprints.id, sprintId)).limit(1);
    if (!sprint) throw new Error("Sprint not found.");
    if (sprint.status === "completed") throw new Error("That sprint is already complete.");
  }
  if (issue.sprintId === sprintId) return;
  await db.update(issues).set({ sprintId, updatedAt: new Date() }).where(eq(issues.id, issueId));
  await recordIssueActivity(db, { issueId, actorId, type: "sprint", fromValue: { id: issue.sprintId }, toValue: { id: sprintId } });
  await notifyIssue(issueId);
}

export async function listSprintBacklog(teamId: string): Promise<{ id: string; title: string; state: string }[]> {
  return getDb()
    .select({ id: issues.id, title: issues.title, state: issues.state })
    .from(issues)
    .where(and(eq(issues.teamId, teamId), isNull(issues.sprintId), isNull(issues.trashedAt)))
    .orderBy(asc(issues.rank))
    .limit(200);
}

export async function listSprintIssues(sprintId: string): Promise<{ id: string; title: string; state: string }[]> {
  return getDb()
    .select({ id: issues.id, title: issues.title, state: issues.state })
    .from(issues)
    .where(and(eq(issues.sprintId, sprintId), isNull(issues.trashedAt)))
    .orderBy(asc(issues.rank));
}
