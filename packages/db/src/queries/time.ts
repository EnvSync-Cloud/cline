import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "../client.js";
import { issueProjects, issueTimeEntries, issues, users } from "../schema/index.js";

export type IssueTimeEntryRecord = {
  id: string;
  issueId: string;
  userId: string;
  userName: string | null;
  userEmail: string | null;
  durationSeconds: number | null;
  startedAt: string | null;
  endedAt: string | null;
  loggedOn: string;
  note: string;
  running: boolean;
};

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toEntry(row: {
  id: string;
  issueId: string;
  userId: string;
  userName: string | null;
  userEmail: string | null;
  durationSeconds: number | null;
  startedAt: Date | null;
  endedAt: Date | null;
  loggedOn: string;
  note: string;
}): IssueTimeEntryRecord {
  return {
    ...row,
    startedAt: iso(row.startedAt),
    endedAt: iso(row.endedAt),
    running: Boolean(row.startedAt && !row.endedAt && row.durationSeconds == null),
  };
}

const columns = {
  id: issueTimeEntries.id,
  issueId: issueTimeEntries.issueId,
  userId: issueTimeEntries.userId,
  userName: users.name,
  userEmail: users.email,
  durationSeconds: issueTimeEntries.durationSeconds,
  startedAt: issueTimeEntries.startedAt,
  endedAt: issueTimeEntries.endedAt,
  loggedOn: issueTimeEntries.loggedOn,
  note: issueTimeEntries.note,
};

export async function listIssueTimeEntries(issueId: string): Promise<IssueTimeEntryRecord[]> {
  const rows = await getDb()
    .select(columns)
    .from(issueTimeEntries)
    .leftJoin(users, eq(issueTimeEntries.userId, users.id))
    .where(eq(issueTimeEntries.issueId, issueId))
    .orderBy(desc(issueTimeEntries.loggedOn), desc(issueTimeEntries.createdAt));
  return rows.map(toEntry);
}

async function openTimer(userId: string) {
  const [row] = await getDb()
    .select()
    .from(issueTimeEntries)
    .where(and(eq(issueTimeEntries.userId, userId), isNull(issueTimeEntries.endedAt), isNull(issueTimeEntries.durationSeconds)))
    .limit(1);
  return row ?? null;
}

function elapsed(startedAt: Date): number {
  return Math.max(1, Math.round((Date.now() - startedAt.getTime()) / 1000));
}

export async function logIssueTime(input: { issueId: string; userId: string; durationSeconds: number; loggedOn?: string | null; note?: string }): Promise<IssueTimeEntryRecord> {
  if (!Number.isFinite(input.durationSeconds) || input.durationSeconds < 1) throw new Error("Duration must be at least one second.");
  const [row] = await getDb()
    .insert(issueTimeEntries)
    .values({
      issueId: input.issueId,
      userId: input.userId,
      durationSeconds: Math.round(input.durationSeconds),
      loggedOn: input.loggedOn || new Date().toISOString().slice(0, 10),
      note: input.note?.trim() ?? "",
    })
    .returning({ id: issueTimeEntries.id });
  if (!row) throw new Error("Failed to log time");
  const entries = await listIssueTimeEntries(input.issueId);
  const created = entries.find((entry) => entry.id === row.id);
  if (!created) throw new Error("Failed to log time");
  return created;
}

export async function startIssueTimer(issueId: string, userId: string): Promise<IssueTimeEntryRecord> {
  const db = getDb();
  const open = await openTimer(userId);
  if (open?.issueId === issueId) {
    const entries = await listIssueTimeEntries(issueId);
    const current = entries.find((entry) => entry.id === open.id);
    if (current) return current;
  }
  if (open?.startedAt) {
    await db
      .update(issueTimeEntries)
      .set({ durationSeconds: elapsed(open.startedAt), endedAt: new Date(), updatedAt: new Date() })
      .where(eq(issueTimeEntries.id, open.id));
  }
  const [row] = await db
    .insert(issueTimeEntries)
    .values({
      issueId,
      userId,
      startedAt: new Date(),
      loggedOn: new Date().toISOString().slice(0, 10),
      note: "",
    })
    .returning({ id: issueTimeEntries.id });
  if (!row) throw new Error("Failed to start the timer");
  const entries = await listIssueTimeEntries(issueId);
  const created = entries.find((entry) => entry.id === row.id);
  if (!created) throw new Error("Failed to start the timer");
  return created;
}

export async function stopIssueTimer(userId: string, issueId?: string | null): Promise<IssueTimeEntryRecord | null> {
  const open = await openTimer(userId);
  if (!open) return null;
  if (issueId && open.issueId !== issueId) throw new Error("The running timer is on a different issue.");
  if (!open.startedAt) throw new Error("Timer is missing a start time.");
  await getDb()
    .update(issueTimeEntries)
    .set({ durationSeconds: elapsed(open.startedAt), endedAt: new Date(), updatedAt: new Date() })
    .where(eq(issueTimeEntries.id, open.id));
  const entries = await listIssueTimeEntries(open.issueId);
  return entries.find((entry) => entry.id === open.id) ?? null;
}

export async function deleteIssueTimeEntry(id: string, actor: { id: string; role: "admin" | "member" }): Promise<void> {
  const [row] = await getDb().select().from(issueTimeEntries).where(eq(issueTimeEntries.id, id)).limit(1);
  if (!row) throw new Error("Time entry not found.");
  if (actor.role !== "admin" && row.userId !== actor.id) throw new Error("You can only delete your own time entries.");
  await getDb().delete(issueTimeEntries).where(eq(issueTimeEntries.id, id));
}

export async function issueTimeRollup(filter: { issueId?: string; userId?: string; projectId?: string }): Promise<{ seconds: number }> {
  const db = getDb();
  const conditions = [];
  if (filter.issueId) conditions.push(eq(issueTimeEntries.issueId, filter.issueId));
  if (filter.userId) conditions.push(eq(issueTimeEntries.userId, filter.userId));
  if (filter.projectId) {
    const primary = await db.select({ id: issues.id }).from(issues).where(eq(issues.projectId, filter.projectId));
    const linked = await db.select({ id: issueProjects.issueId }).from(issueProjects).where(eq(issueProjects.projectId, filter.projectId));
    const ids = [...new Set([...primary.map((row) => row.id), ...linked.map((row) => row.id)])];
    if (ids.length === 0) return { seconds: 0 };
    conditions.push(inArray(issueTimeEntries.issueId, ids));
  }
  const rows = await db
    .select({ durationSeconds: issueTimeEntries.durationSeconds, startedAt: issueTimeEntries.startedAt, endedAt: issueTimeEntries.endedAt })
    .from(issueTimeEntries)
    .where(conditions.length > 0 ? and(...conditions) : undefined);
  let seconds = 0;
  for (const row of rows) {
    if (row.durationSeconds != null) seconds += row.durationSeconds;
    else if (row.startedAt && !row.endedAt) seconds += elapsed(row.startedAt);
  }
  return { seconds };
}
