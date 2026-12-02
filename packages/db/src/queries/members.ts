import type { MemberRole, UserStatus } from "@cline/config";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { getDb } from "../client.js";
import { sessions, users } from "../schema/auth.js";
import { teamMembers, teams } from "../schema/workspace.js";

export type MemberTeam = { id: string; key: string; name: string };

export type MemberRecord = {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: MemberRole;
  status: UserStatus;
  suspendReason: string | null;
  suspendedAt: string | null;
  removedAt: string | null;
  lastSeenAt: string | null;
  teams: MemberTeam[];
};

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

async function activeAdminCount(exceptId?: string): Promise<number> {
  const rows = await getDb()
    .select({ total: sql<number>`count(*)` })
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.status, "active"), exceptId ? ne(users.id, exceptId) : undefined));
  return Number(rows[0]?.total ?? 0);
}

async function loadUser(userId: string) {
  const [user] = await getDb().select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new Error("Member not found.");
  return user;
}

function guardSelf(actorId: string, userId: string, verb: string) {
  if (actorId === userId) throw new Error(`You cannot ${verb} yourself.`);
}

async function guardLastAdmin(user: { id: string; role: MemberRole; status: string }, verb: string) {
  if (user.role === "admin" && user.status === "active") {
    const others = await activeAdminCount(user.id);
    if (others < 1) throw new Error(`You cannot ${verb} the last active admin.`);
  }
}

export async function listMembers(): Promise<MemberRecord[]> {
  const db = getDb();
  const people = await db.select().from(users).orderBy(asc(users.email));
  const links = await db
    .select({
      userId: teamMembers.userId,
      id: teams.id,
      key: teams.key,
      name: teams.name,
    })
    .from(teamMembers)
    .innerJoin(teams, eq(teamMembers.teamId, teams.id))
    .where(sql`${teams.archivedAt} is null`);
  const byUser = new Map<string, MemberTeam[]>();
  for (const link of links) {
    const list = byUser.get(link.userId) ?? [];
    list.push({ id: link.id, key: link.key, name: link.name });
    byUser.set(link.userId, list);
  }
  return people.map((user) => ({
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    role: user.role,
    status: user.status,
    suspendReason: user.suspendReason,
    suspendedAt: iso(user.suspendedAt),
    removedAt: iso(user.removedAt),
    lastSeenAt: iso(user.lastSeenAt),
    teams: byUser.get(user.id) ?? [],
  }));
}

export async function setMemberRole(actorId: string, userId: string, role: MemberRole): Promise<void> {
  if (role !== "admin" && role !== "member") throw new Error("Unknown role.");
  const user = await loadUser(userId);
  if (user.role === "admin" && role !== "admin") await guardLastAdmin(user, "demote");
  if (actorId === userId && role !== "admin" && user.role === "admin") await guardLastAdmin(user, "demote");
  await getDb().update(users).set({ role, updatedAt: new Date() }).where(eq(users.id, userId));
}

export async function suspendMember(actorId: string, userId: string, reason: string): Promise<void> {
  guardSelf(actorId, userId, "suspend");
  const user = await loadUser(userId);
  if (user.status === "removed") throw new Error("This member was removed.");
  await guardLastAdmin(user, "suspend");
  const db = getDb();
  await db
    .update(users)
    .set({
      status: "suspended",
      suspendedAt: new Date(),
      suspendedBy: actorId,
      suspendReason: reason.trim() || null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export async function unsuspendMember(userId: string): Promise<void> {
  const user = await loadUser(userId);
  if (user.status !== "suspended") throw new Error("Only a suspended member can be restored.");
  await getDb()
    .update(users)
    .set({
      status: "active",
      suspendedAt: null,
      suspendedBy: null,
      suspendReason: null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
}

export async function removeMember(actorId: string, userId: string): Promise<void> {
  guardSelf(actorId, userId, "remove");
  const user = await loadUser(userId);
  if (user.status === "removed") return;
  await guardLastAdmin(user, "remove");
  const db = getDb();
  await db
    .update(users)
    .set({ status: "removed", removedAt: new Date(), updatedAt: new Date() })
    .where(eq(users.id, userId));
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export async function touchLastSeen(userId: string): Promise<void> {
  await getDb()
    .update(users)
    .set({ lastSeenAt: new Date() })
    .where(and(eq(users.id, userId), sql`(${users.lastSeenAt} is null or ${users.lastSeenAt} < now() - interval '60 seconds')`));
}
