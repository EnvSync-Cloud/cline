import { hashToken } from "@cline/helpers";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "../client.js";
import { invites, sessions, users } from "../schema/index.js";

export async function findUserBySessionToken(token: string) {
  const db = getDb();
  const rows = await db
    .select({ user: users, session: sessions })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return { user: row.user, sessionId: row.session.id };
}

export async function createSession(userId: string, rawToken: string, expiresAt: Date) {
  const db = getDb();
  await db.insert(sessions).values({
    userId,
    tokenHash: hashToken(rawToken),
    expiresAt,
  });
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
    .where(and(eq(invites.tokenHash, hashToken(rawToken)), eq(invites.email, email.toLowerCase()), isNull(invites.usedAt), gt(invites.expiresAt, new Date())))
    .limit(1);
  return rows[0] ?? null;
}

export async function findInviteByToken(rawToken: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(invites)
    .where(and(eq(invites.tokenHash, hashToken(rawToken)), isNull(invites.usedAt), gt(invites.expiresAt, new Date())))
    .limit(1);
  return rows[0] ?? null;
}
