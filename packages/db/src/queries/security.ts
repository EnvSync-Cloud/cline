import { API_KEY_SCOPES, type ApiKeyScope } from "@cline/config";
import { getRedis } from "@cline/cache";
import { generateApiKey, hashToken } from "@cline/helpers";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { getDb } from "../client.js";
import { authChallenges, passkeys, personalApiKeys, sessions, users } from "../schema/index.js";
import { getWorkspaceSettings } from "./settings.js";

const CHALLENGE_TTL_SECONDS = 300;

export type PasskeyView = {
  id: string;
  deviceName: string;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
};

export type ApiKeyView = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

export type DeviceSessionView = {
  id: string;
  userId: string;
  userAgent: string | null;
  ip: string | null;
  deviceLabel: string | null;
  lastActiveAt: string | null;
  createdAt: string;
  expiresAt: string;
};

function challengeKey(purpose: string, challenge: string) {
  return `webauthn:${purpose}:${challenge}`;
}

export async function saveAuthChallenge(input: { userId: string | null; challenge: string; purpose: "register" | "login" }) {
  const expiresAt = new Date(Date.now() + CHALLENGE_TTL_SECONDS * 1000);
  const redis = await getRedis();
  if (redis.available) {
    await redis.set(challengeKey(input.purpose, input.challenge), JSON.stringify({ userId: input.userId }), CHALLENGE_TTL_SECONDS);
  }
  await getDb().insert(authChallenges).values({
    userId: input.userId,
    challenge: input.challenge,
    purpose: input.purpose,
    expiresAt,
  });
}

export async function consumeAuthChallenge(challenge: string, purpose: "register" | "login"): Promise<{ userId: string | null } | null> {
  const redis = await getRedis();
  const key = challengeKey(purpose, challenge);
  if (redis.available) {
    const raw = await redis.get(key);
    if (raw) {
      await redis.del(key);
      await getDb().delete(authChallenges).where(and(eq(authChallenges.challenge, challenge), eq(authChallenges.purpose, purpose)));
      try {
        const parsed = JSON.parse(raw) as { userId?: string | null };
        return { userId: parsed.userId ?? null };
      } catch {
        return null;
      }
    }
  }
  const [row] = await getDb()
    .select()
    .from(authChallenges)
    .where(and(eq(authChallenges.challenge, challenge), eq(authChallenges.purpose, purpose), gt(authChallenges.expiresAt, new Date())))
    .limit(1);
  if (!row) return null;
  await getDb().delete(authChallenges).where(eq(authChallenges.id, row.id));
  return { userId: row.userId };
}

export async function listPasskeys(userId: string): Promise<PasskeyView[]> {
  const rows = await getDb().select().from(passkeys).where(eq(passkeys.userId, userId)).orderBy(desc(passkeys.createdAt));
  return rows.map((row) => ({
    id: row.id,
    deviceName: row.deviceName || "Passkey",
    backedUp: row.backedUp,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  }));
}

export async function getPasskeyByCredentialId(credentialId: string) {
  const [row] = await getDb().select().from(passkeys).where(eq(passkeys.credentialId, credentialId)).limit(1);
  return row ?? null;
}

export async function listPasskeyCredentials(userId: string) {
  const rows = await getDb().select().from(passkeys).where(eq(passkeys.userId, userId));
  return rows.map((row) => ({ credentialId: row.credentialId, transports: row.transports ?? [] }));
}

export async function insertPasskey(input: {
  userId: string;
  credentialId: string;
  publicKey: Buffer;
  counter: number;
  transports: string[];
  deviceName: string;
  backedUp: boolean;
}) {
  const [row] = await getDb()
    .insert(passkeys)
    .values({
      userId: input.userId,
      credentialId: input.credentialId,
      publicKey: input.publicKey,
      counter: input.counter,
      transports: input.transports,
      deviceName: input.deviceName.trim() || "Passkey",
      backedUp: input.backedUp,
    })
    .returning({ id: passkeys.id });
  if (!row) throw new Error("Could not save the passkey");
  return row.id;
}

export async function renamePasskey(id: string, userId: string, deviceName: string) {
  const name = deviceName.trim();
  if (!name) throw new Error("Name the passkey.");
  const [row] = await getDb().update(passkeys).set({ deviceName: name }).where(and(eq(passkeys.id, id), eq(passkeys.userId, userId))).returning({ id: passkeys.id });
  if (!row) throw new Error("Passkey not found");
}

export async function deletePasskey(id: string, userId: string) {
  const [row] = await getDb().delete(passkeys).where(and(eq(passkeys.id, id), eq(passkeys.userId, userId))).returning({ id: passkeys.id });
  if (!row) throw new Error("Passkey not found");
}

export async function touchPasskey(id: string, counter: number) {
  await getDb().update(passkeys).set({ counter, lastUsedAt: new Date() }).where(eq(passkeys.id, id));
}

export function assertApiKeyScopes(scopes: string[]): ApiKeyScope[] {
  if (scopes.length === 0) throw new Error("Choose at least one scope.");
  const unique = [...new Set(scopes)];
  for (const scope of unique) {
    if (!(API_KEY_SCOPES as readonly string[]).includes(scope)) throw new Error("Unknown API key scope.");
  }
  return unique as ApiKeyScope[];
}

export async function listApiKeys(userId: string): Promise<ApiKeyView[]> {
  const rows = await getDb().select().from(personalApiKeys).where(eq(personalApiKeys.userId, userId)).orderBy(desc(personalApiKeys.createdAt));
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: row.scopes ?? [],
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    lastUsedIp: row.lastUsedIp,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function createPersonalApiKey(input: { userId: string; name: string; scopes: string[]; expiresAt?: Date | null }) {
  const name = input.name.trim();
  if (!name || name.length > 80) throw new Error("Name the key in 80 characters or fewer.");
  const scopes = assertApiKeyScopes(input.scopes);
  const user = await getDb().select().from(users).where(eq(users.id, input.userId)).limit(1);
  const account = user[0];
  if (!account || account.status !== "active") throw new Error("That account cannot create keys.");
  if (account.role !== "admin") {
    const settings = await getWorkspaceSettings();
    if (!settings.allowMemberApiKeys) throw new Error("Members cannot create personal API keys.");
  }
  if (input.expiresAt && input.expiresAt.getTime() <= Date.now()) throw new Error("Expiry must be in the future.");
  const generated = generateApiKey();
  const [row] = await getDb()
    .insert(personalApiKeys)
    .values({
      userId: input.userId,
      name,
      prefix: generated.prefix,
      keyHash: generated.hash,
      scopes,
      expiresAt: input.expiresAt ?? null,
    })
    .returning({ id: personalApiKeys.id });
  if (!row) throw new Error("Could not create the API key");
  return { id: row.id, token: generated.token, prefix: generated.prefix, scopes };
}

export async function revokePersonalApiKey(id: string, userId: string, asAdmin = false) {
  const [existing] = await getDb().select().from(personalApiKeys).where(eq(personalApiKeys.id, id)).limit(1);
  if (!existing || existing.revokedAt) throw new Error("API key not found");
  if (existing.userId !== userId && !asAdmin) throw new Error("API key not found");
  await getDb().update(personalApiKeys).set({ revokedAt: new Date() }).where(eq(personalApiKeys.id, id));
  return existing.userId;
}

export async function authenticatePersonalApiKey(token: string, ip: string | null) {
  if (!token.startsWith("cln_pat_")) return null;
  const [row] = await getDb()
    .select({ key: personalApiKeys, user: users })
    .from(personalApiKeys)
    .innerJoin(users, eq(users.id, personalApiKeys.userId))
    .where(eq(personalApiKeys.keyHash, hashToken(token)))
    .limit(1);
  if (!row || row.key.revokedAt) return null;
  if (row.key.expiresAt && row.key.expiresAt.getTime() <= Date.now()) return null;
  if (row.user.status !== "active") return null;
  if (row.user.role !== "admin" && row.user.role !== "member") return null;
  if (row.user.role !== "admin") {
    const settings = await getWorkspaceSettings();
    if (!settings.allowMemberApiKeys) return null;
  }
  const stale = !row.key.lastUsedAt || Date.now() - row.key.lastUsedAt.getTime() >= 60_000;
  if (stale) {
    await getDb().update(personalApiKeys).set({ lastUsedAt: new Date(), lastUsedIp: ip || null }).where(eq(personalApiKeys.id, row.key.id));
  }
  return {
    keyId: row.key.id,
    scopes: (row.key.scopes ?? []) as string[],
    user: row.user,
  };
}

export async function listDeviceSessions(userId: string): Promise<DeviceSessionView[]> {
  const rows = await getDb()
    .select()
    .from(sessions)
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())))
    .orderBy(desc(sessions.lastActiveAt));
  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    userAgent: row.userAgent,
    ip: row.ip,
    deviceLabel: row.deviceLabel,
    lastActiveAt: row.lastActiveAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  }));
}

export async function revokeDeviceSession(id: string, actor: { id: string; role: "admin" | "member" }) {
  const [row] = await getDb().select().from(sessions).where(and(eq(sessions.id, id), isNull(sessions.revokedAt))).limit(1);
  if (!row) throw new Error("Session not found");
  if (row.userId !== actor.id && actor.role !== "admin") throw new Error("Session not found");
  await getDb().update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, id));
  return { userId: row.userId, sessionId: row.id };
}

export async function revokeOtherDeviceSessions(userId: string, keepId: string) {
  const revoked = await getDb()
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt), sql`${sessions.id} <> ${keepId}`))
    .returning({ id: sessions.id });
  return revoked.length;
}

export async function revokeEverySession() {
  const revoked = await getDb().update(sessions).set({ revokedAt: new Date() }).where(isNull(sessions.revokedAt)).returning({ id: sessions.id });
  return revoked.length;
}

export async function passkeyAdoption() {
  const active = await getDb().select({ id: users.id }).from(users).where(eq(users.status, "active"));
  const keys = await getDb().selectDistinct({ userId: passkeys.userId }).from(passkeys);
  const activeIds = new Set(active.map((row) => row.id));
  return { activeUsers: active.length, withPasskey: keys.filter((row) => activeIds.has(row.userId)).length };
}
