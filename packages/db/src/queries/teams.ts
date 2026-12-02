import {
  DEFAULT_TEAM_INHERIT,
  ESTIMATE_SCALES,
  MAX_TEAM_DEPTH,
  TEAM_KEY_REGEX,
  TEAM_VISIBILITY,
  type EstimateScale,
  type MemberRole,
  type TeamInherit,
  type TeamMemberRole,
  type TeamVisibility,
} from "@cline/config";
import { assertDepth, buildTree, wouldCycle } from "@cline/helpers";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "../client.js";
import { users } from "../schema/auth.js";
import { issues } from "../schema/issues.js";
import { boards, teamMembers, teams } from "../schema/workspace.js";
import type { TeamItem } from "../view.js";

export type TeamRecord = TeamItem & {
  description: string;
  icon: string | null;
  visibility: TeamVisibility;
  parentTeamId: string | null;
  depth: number;
  inherit: TeamInherit;
  archivedAt: string | null;
  createdAt: string;
  estimateScale: EstimateScale;
  memberCount: number;
  issueCount: number;
};

export type TeamTreeNode = TeamRecord & { children: TeamTreeNode[] };

export type TeamMemberRecord = {
  userId: string;
  email: string;
  name: string | null;
  role: TeamMemberRole;
  status: string;
};

type Viewer = { id: string; role: MemberRole };

function normalizeKey(key: string): string {
  const value = key.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  if (!TEAM_KEY_REGEX.test(value)) throw new Error("Shortcode must be 2–6 characters, start with a letter, and use A–Z or 0–9.");
  return value;
}

function inheritOf(value: TeamInherit | null | undefined): TeamInherit {
  return {
    workflow: Boolean(value?.workflow),
    labels: Boolean(value?.labels),
    cycles: Boolean(value?.cycles),
    estimates: Boolean(value?.estimates),
  };
}

function isUnique(error: unknown): boolean {
  const code = (error as { code?: string; cause?: { code?: string } })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
  return code === "23505";
}

async function counts(): Promise<{ members: Map<string, number>; issues: Map<string, number> }> {
  const db = getDb();
  const memberRows = await db.select({ teamId: teamMembers.teamId, total: sql<number>`count(*)` }).from(teamMembers).groupBy(teamMembers.teamId);
  const issueRows = await db
    .select({ teamId: issues.teamId, total: sql<number>`count(*)` })
    .from(issues)
    .where(isNull(issues.trashedAt))
    .groupBy(issues.teamId);
  return {
    members: new Map(memberRows.map((row) => [row.teamId, Number(row.total)])),
    issues: new Map(issueRows.filter((row) => row.teamId).map((row) => [row.teamId as string, Number(row.total)])),
  };
}

function toRecord(row: typeof teams.$inferSelect, memberCount: number, issueCount: number): TeamRecord {
  return {
    id: row.id,
    name: row.name,
    key: row.key,
    color: row.color,
    description: row.description,
    icon: row.icon,
    visibility: row.visibility,
    parentTeamId: row.parentTeamId,
    depth: row.depth,
    inherit: inheritOf(row.inherit),
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    estimateScale: row.estimateScale,
    memberCount,
    issueCount,
  };
}

async function allTeams(): Promise<TeamRecord[]> {
  const tally = await counts();
  const rows = await getDb().select().from(teams).orderBy(asc(teams.name));
  return rows.map((row) => toRecord(row, tally.members.get(row.id) ?? 0, tally.issues.get(row.id) ?? 0));
}

export async function listTeams(): Promise<TeamItem[]> {
  const rows = await allTeams();
  return rows.filter((team) => !team.archivedAt).map((team) => ({ id: team.id, name: team.name, key: team.key, color: team.color }));
}

async function membershipIds(userId: string): Promise<Set<string>> {
  const rows = await getDb().select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, userId));
  return new Set(rows.map((row) => row.teamId));
}

function canSee(team: TeamRecord, viewer: Viewer, memberOf: Set<string>, byId: Map<string, TeamRecord>): boolean {
  if (viewer.role === "admin") return true;
  if (team.visibility === "public") return true;
  if (memberOf.has(team.id)) return true;
  if (team.visibility === "restricted" && team.parentTeamId && memberOf.has(team.parentTeamId)) return true;
  if (team.visibility === "restricted" && team.parentTeamId) {
    const parent = byId.get(team.parentTeamId);
    if (parent && memberOf.has(parent.id)) return true;
  }
  return false;
}

export async function listTeamsForUser(viewer: Viewer): Promise<TeamRecord[]> {
  const rows = (await allTeams()).filter((team) => !team.archivedAt);
  const byId = new Map(rows.map((team) => [team.id, team]));
  const memberOf = viewer.role === "admin" ? new Set(rows.map((team) => team.id)) : await membershipIds(viewer.id);
  return rows.filter((team) => canSee(team, viewer, memberOf, byId));
}

export async function listTeamTree(viewer: Viewer): Promise<TeamTreeNode[]> {
  return buildTree(await listTeamsForUser(viewer));
}

export async function getTeamByKey(key: string): Promise<TeamRecord | null> {
  const rows = await allTeams();
  return rows.find((team) => team.key === key.trim().toUpperCase()) ?? null;
}

export async function listTeamMembers(teamId: string): Promise<TeamMemberRecord[]> {
  const rows = await getDb()
    .select({
      userId: users.id,
      email: users.email,
      name: users.name,
      role: teamMembers.role,
      status: users.status,
    })
    .from(teamMembers)
    .innerJoin(users, eq(teamMembers.userId, users.id))
    .where(eq(teamMembers.teamId, teamId))
    .orderBy(asc(users.email));
  return rows.map((row) => ({ ...row, role: row.role === "lead" ? "lead" : "member" }));
}

async function parentDepth(parentTeamId: string | null): Promise<{ depth: number; parent: typeof teams.$inferSelect | null }> {
  if (!parentTeamId) return { depth: 1, parent: null };
  const [parent] = await getDb().select().from(teams).where(eq(teams.id, parentTeamId)).limit(1);
  if (!parent || parent.archivedAt) throw new Error("Choose an active parent team.");
  const depth = parent.depth + 1;
  assertDepth(depth);
  return { depth, parent };
}

export async function createTeam(input: {
  name: string;
  key: string;
  color?: string;
  description?: string;
  icon?: string | null;
  visibility?: TeamVisibility;
  parentTeamId?: string | null;
  createdBy?: string | null;
}): Promise<TeamItem> {
  const name = input.name.trim();
  const key = normalizeKey(input.key);
  if (!name) throw new Error("A team needs a name and a shortcode.");
  const visibility = input.visibility ?? "public";
  if (!TEAM_VISIBILITY.includes(visibility)) throw new Error("Unknown visibility.");
  const { depth } = await parentDepth(input.parentTeamId ?? null);
  try {
    const [team] = await getDb()
      .insert(teams)
      .values({
        name,
        key,
        color: input.color || "#5e6ad2",
        description: input.description?.trim() ?? "",
        icon: input.icon ?? null,
        visibility,
        parentTeamId: input.parentTeamId ?? null,
        depth,
        inherit: DEFAULT_TEAM_INHERIT,
        createdBy: input.createdBy ?? null,
      })
      .returning();
    if (!team) throw new Error("Failed to create the team");
    await getDb().insert(boards).values({ teamId: team.id, name: "General", rank: "a0" });
    if (input.createdBy) {
      await getDb().insert(teamMembers).values({ teamId: team.id, userId: input.createdBy, role: "lead" }).onConflictDoNothing();
    }
    return { id: team.id, name: team.name, key: team.key, color: team.color };
  } catch (error) {
    if (isUnique(error)) throw new Error("That shortcode is already in use.");
    throw error;
  }
}

export async function updateTeam(input: {
  id: string;
  name?: string;
  key?: string;
  color?: string;
  description?: string;
  icon?: string | null;
  visibility?: TeamVisibility;
  inherit?: Partial<TeamInherit>;
  estimateScale?: EstimateScale;
}): Promise<void> {
  const [current] = await getDb().select().from(teams).where(eq(teams.id, input.id)).limit(1);
  if (!current) throw new Error("Team not found.");
  const key = input.key !== undefined ? normalizeKey(input.key) : current.key;
  const name = input.name !== undefined ? input.name.trim() : current.name;
  if (!name) throw new Error("A team needs a name.");
  const visibility = input.visibility ?? current.visibility;
  if (!TEAM_VISIBILITY.includes(visibility)) throw new Error("Unknown visibility.");
  const inherit = { ...inheritOf(current.inherit), ...input.inherit };
  const estimateScale = input.estimateScale ?? current.estimateScale;
  if (!ESTIMATE_SCALES.includes(estimateScale)) throw new Error("Unknown estimate scale.");
  try {
    await getDb()
      .update(teams)
      .set({
        name,
        key,
        color: input.color ?? current.color,
        description: input.description !== undefined ? input.description.trim() : current.description,
        icon: input.icon !== undefined ? input.icon : current.icon,
        visibility,
        inherit,
        estimateScale,
      })
      .where(eq(teams.id, input.id));
  } catch (error) {
    if (isUnique(error)) throw new Error("That shortcode is already in use.");
    throw error;
  }
}

function deepest(teamId: string, byParent: Map<string, string[]>): number {
  let max = 0;
  const walk = (id: string, depth: number) => {
    max = Math.max(max, depth);
    for (const child of byParent.get(id) ?? []) walk(child, depth + 1);
  };
  walk(teamId, 0);
  return max;
}

export async function moveTeam(teamId: string, parentTeamId: string | null): Promise<void> {
  const rows = await getDb().select().from(teams).where(isNull(teams.archivedAt));
  const byId = new Map(rows.map((row) => [row.id, row]));
  const team = byId.get(teamId);
  if (!team) throw new Error("Team not found.");
  const parentOf = new Map(rows.map((row) => [row.id, row.parentTeamId]));
  if (wouldCycle(teamId, parentTeamId, parentOf)) throw new Error("A team cannot be moved under itself or one of its sub-teams.");
  let newDepth = 1;
  if (parentTeamId) {
    const parent = byId.get(parentTeamId);
    if (!parent) throw new Error("Choose an active parent team.");
    newDepth = parent.depth + 1;
  }
  const byParent = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.parentTeamId) continue;
    const list = byParent.get(row.parentTeamId) ?? [];
    list.push(row.id);
    byParent.set(row.parentTeamId, list);
  }
  const relative = deepest(teamId, byParent);
  assertDepth(newDepth + relative);
  const delta = newDepth - team.depth;
  const ids: string[] = [];
  const collect = (id: string) => {
    ids.push(id);
    for (const child of byParent.get(id) ?? []) collect(child);
  };
  collect(teamId);
  await getDb().transaction(async (tx) => {
    await tx.update(teams).set({ parentTeamId, depth: newDepth }).where(eq(teams.id, teamId));
    const descendants = ids.filter((id) => id !== teamId);
    if (descendants.length === 0 || delta === 0) return;
    const current = rows.filter((row) => descendants.includes(row.id));
    for (const row of current) {
      await tx.update(teams).set({ depth: row.depth + delta }).where(eq(teams.id, row.id));
    }
  });
}

export async function archiveTeam(teamId: string): Promise<void> {
  const [team] = await getDb().select().from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!team) throw new Error("Team not found.");
  await getDb().update(teams).set({ archivedAt: new Date() }).where(eq(teams.id, teamId));
}

export async function addTeamMember(teamId: string, userId: string, role: TeamMemberRole = "member"): Promise<void> {
  const [user] = await getDb().select({ id: users.id, status: users.status }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user || user.status === "removed") throw new Error("Member not found.");
  await getDb()
    .insert(teamMembers)
    .values({ teamId, userId, role: role === "lead" ? "lead" : "member" })
    .onConflictDoUpdate({ target: [teamMembers.teamId, teamMembers.userId], set: { role: role === "lead" ? "lead" : "member" } });
}

export async function removeTeamMember(teamId: string, userId: string): Promise<void> {
  await getDb().delete(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)));
}

export async function setTeamMemberRole(teamId: string, userId: string, role: TeamMemberRole): Promise<void> {
  await addTeamMember(teamId, userId, role);
}

export async function addUserToTeams(userId: string, teamIds: string[]): Promise<void> {
  const ids = [...new Set(teamIds.filter(Boolean))];
  if (ids.length === 0) return;
  const existing = await getDb().select({ id: teams.id }).from(teams).where(inArray(teams.id, ids));
  if (existing.length === 0) return;
  await getDb()
    .insert(teamMembers)
    .values(existing.map((team) => ({ teamId: team.id, userId, role: "member" as const })))
    .onConflictDoNothing();
}
