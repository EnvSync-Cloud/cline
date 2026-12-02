import { hashToken } from "@cline/helpers";
import { and, asc, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { getDb } from "../client.js";
import { invites, sessions, users } from "../schema/index.js";

export async function findUserBySessionToken(token: string) {
  const db = getDb();
  const rows = await db
    .select({ user: users, session: sessions })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date()), isNull(sessions.revokedAt)))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const stale = !row.session.lastActiveAt || Date.now() - row.session.lastActiveAt.getTime() >= 60_000;
  if (stale) {
    const cutoff = new Date(Date.now() - 60_000);
    try {
      await db
        .update(sessions)
        .set({ lastActiveAt: new Date() })
        .where(and(eq(sessions.id, row.session.id), or(isNull(sessions.lastActiveAt), lt(sessions.lastActiveAt, cutoff))));
    } catch {
      /* last-active is best effort */
    }
  }
  return {
    user: row.user,
    sessionId: row.session.id,
    userAgent: row.session.userAgent ?? null,
    ip: row.session.ip ?? null,
    deviceLabel: row.session.deviceLabel ?? null,
  };
}

export type SessionDevice = {
  userAgent?: string | null;
  ip?: string | null;
  deviceLabel?: string | null;
};

export async function createSession(userId: string, rawToken: string, expiresAt: Date, device?: SessionDevice) {
  const db = getDb();
  await db.insert(sessions).values({
    userId,
    tokenHash: hashToken(rawToken),
    expiresAt,
    userAgent: device?.userAgent ?? null,
    ip: device?.ip ?? null,
    deviceLabel: device?.deviceLabel ?? null,
    lastActiveAt: new Date(),
  });
}

/** Fill null user-agent / IP / device-label on an existing session without overwriting set values. */
export async function backfillSessionDevice(sessionId: string, device: SessionDevice): Promise<boolean> {
  const userAgent = device.userAgent?.trim() || null;
  const ip = device.ip?.trim() || null;
  const deviceLabel = device.deviceLabel?.trim() || null;
  if (!userAgent && !ip && !deviceLabel) return false;
  const db = getDb();
  const rows = await db
    .update(sessions)
    .set({
      userAgent: sql`coalesce(${sessions.userAgent}, ${userAgent})`,
      ip: sql`coalesce(${sessions.ip}, ${ip})`,
      deviceLabel: sql`coalesce(${sessions.deviceLabel}, ${deviceLabel})`,
    })
    .where(
      and(
        eq(sessions.id, sessionId),
        or(
          userAgent ? isNull(sessions.userAgent) : sql`false`,
          ip ? isNull(sessions.ip) : sql`false`,
          deviceLabel ? isNull(sessions.deviceLabel) : sql`false`,
        ),
      ),
    )
    .returning({ id: sessions.id });
  return rows.length > 0;
}

export async function deleteSessionByToken(token: string) {
  const db = getDb();
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}

export async function ensureDevUser() {
  const db = getDb();
  const email = "dev@cline.local";
  const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing[0]) return existing[0];
  const [created] = await db.insert(users).values({ email, name: "Local Dev", role: "admin" }).returning();
  if (!created) throw new Error("Failed to create the local development user");
  return created;
}

export async function findUserById(id: string) {
  const db = getDb();
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function findActiveAdmin() {
  const rows = await getDb()
    .select()
    .from(users)
    .where(and(eq(users.role, "admin"), eq(users.status, "active")))
    .orderBy(asc(users.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function findUserByEmail(email: string) {
  const db = getDb();
  const rows = await db.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);
  return rows[0] ?? null;
}

export async function findValidInvite(email: string, rawToken: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(invites)
    .where(and(eq(invites.tokenHash, hashToken(rawToken)), eq(invites.email, email.toLowerCase()), isNull(invites.usedAt), isNull(invites.revokedAt), gt(invites.expiresAt, new Date())))
    .limit(1);
  return rows[0] ?? null;
}

export async function createInviteRecord(input: {
  email: string;
  rawToken: string;
  invitedBy: string | null;
  expiresAt: Date;
  role?: "admin" | "member";
  teamIds?: string[];
}) {
  const { assertEmailDomainAllowed } = await import("./settings.js");
  await assertEmailDomainAllowed(input.email);
  const db = getDb();
  const [invite] = await db
    .insert(invites)
    .values({
      email: input.email.toLowerCase(),
      tokenHash: hashToken(input.rawToken),
      invitedBy: input.invitedBy,
      expiresAt: input.expiresAt,
      role: input.role ?? "member",
      teamIds: input.teamIds ?? [],
    })
    .returning();
  if (!invite) throw new Error("Failed to create invite");
  return invite;
}

export async function listOpenInvites() {
  const db = getDb();
  return db.select().from(invites).where(isNull(invites.usedAt)).orderBy(sql`${invites.createdAt} desc`);
}

export async function revokeInvite(id: string) {
  const db = getDb();
  const rows = await db.update(invites).set({ revokedAt: new Date() }).where(and(eq(invites.id, id), isNull(invites.usedAt), isNull(invites.revokedAt))).returning();
  return rows[0] ?? null;
}

export async function replaceInviteToken(id: string, rawToken: string, expiresAt: Date) {
  const db = getDb();
  const rows = await db
    .update(invites)
    .set({ tokenHash: hashToken(rawToken), expiresAt, revokedAt: null })
    .where(and(eq(invites.id, id), isNull(invites.usedAt)))
    .returning();
  return rows[0] ?? null;
}

export async function consumeInvite(id: string) {
  const db = getDb();
  const rows = await db.update(invites).set({ usedAt: new Date() }).where(and(eq(invites.id, id), isNull(invites.usedAt))).returning();
  return rows[0] ?? null;
}

export async function upsertOidcUser(input: {
  email: string;
  name: string | null;
  avatarUrl: string | null;
  oidcSubject: string;
  role?: "admin" | "member";
}) {
  const db = getDb();
  const email = input.email.toLowerCase();
  const bySubject = await db.select().from(users).where(eq(users.oidcSubject, input.oidcSubject)).limit(1);
  if (bySubject[0]) {
    const [updated] = await db
      .update(users)
      .set({
        email,
        name: input.name ?? bySubject[0].name,
        avatarUrl: input.avatarUrl ?? bySubject[0].avatarUrl,
        role: input.role ?? bySubject[0].role,
        updatedAt: new Date(),
      })
      .where(eq(users.id, bySubject[0].id))
      .returning();
    if (!updated) throw new Error("Failed to update user");
    return updated;
  }
  const byEmail = await findUserByEmail(email);
  if (byEmail) {
    const [updated] = await db
      .update(users)
      .set({
        oidcSubject: input.oidcSubject,
        name: input.name ?? byEmail.name,
        avatarUrl: input.avatarUrl ?? byEmail.avatarUrl,
        role: input.role ?? byEmail.role,
        updatedAt: new Date(),
      })
      .where(eq(users.id, byEmail.id))
      .returning();
    if (!updated) throw new Error("Failed to update user");
    return updated;
  }
  const [created] = await db
    .insert(users)
    .values({
      email,
      name: input.name,
      avatarUrl: input.avatarUrl,
      oidcSubject: input.oidcSubject,
      role: input.role ?? "member",
    })
    .returning();
  if (!created) throw new Error("Failed to create user");
  return created;
}

export async function findInviteByToken(rawToken: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(invites)
    .where(and(eq(invites.tokenHash, hashToken(rawToken)), isNull(invites.usedAt), isNull(invites.revokedAt), gt(invites.expiresAt, new Date())))
    .limit(1);
  return rows[0] ?? null;
}
