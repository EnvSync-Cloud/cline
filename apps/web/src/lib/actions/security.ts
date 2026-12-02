"use server";

import { API_KEY_SCOPES } from "@cline/config";
import {
  createPersonalApiKey,
  deletePasskey,
  listApiKeys,
  listDeviceSessions,
  listPasskeys,
  passkeyAdoption,
  renamePasskey,
  revokeDeviceSession,
  revokeEverySession,
  revokeOtherDeviceSessions,
  revokePersonalApiKey,
  updateSecurityPolicy,
  effectiveSessionTtlSeconds,
  getWorkspaceSettings,
} from "@cline/db";
import { z } from "zod";
import { actor, audit, requireAdmin } from "../action-context";
import { getAccountSession } from "../auth";

export async function loadSecurityAction() {
  const user = await actor();
  const session = await getAccountSession();
  const [passkeys, keys, devices] = await Promise.all([listPasskeys(user.id), listApiKeys(user.id), listDeviceSessions(user.id)]);
  return { passkeys, keys, devices, currentSessionId: session?.sessionId ?? null };
}

export async function renamePasskeyAction(id: string, deviceName: string) {
  const user = await actor();
  const parsed = z.object({ id: z.string().uuid(), deviceName: z.string().min(1).max(80) }).parse({ id, deviceName });
  await renamePasskey(parsed.id, user.id, parsed.deviceName);
  await audit("passkey.renamed", "passkey", parsed.id, { deviceName: parsed.deviceName });
}

export async function removePasskeyAction(id: string) {
  const user = await actor();
  const parsed = z.string().uuid().parse(id);
  await deletePasskey(parsed, user.id);
  await audit("passkey.removed", "passkey", parsed);
}

export async function createApiKeyAction(input: { name: string; scopes: string[]; expiresAt?: string | null }) {
  const user = await actor();
  const parsed = z
    .object({
      name: z.string().min(1).max(80),
      scopes: z.array(z.enum(API_KEY_SCOPES)).min(1),
      expiresAt: z.string().datetime().nullable().optional(),
    })
    .parse(input);
  const created = await createPersonalApiKey({
    userId: user.id,
    name: parsed.name,
    scopes: parsed.scopes,
    expiresAt: parsed.expiresAt ? new Date(parsed.expiresAt) : null,
  });
  await audit("api_key.created", "api_key", created.id, { prefix: created.prefix, scopes: created.scopes });
  return { id: created.id, token: created.token, prefix: created.prefix };
}

export async function revokeApiKeyAction(id: string) {
  const user = await actor();
  const parsed = z.string().uuid().parse(id);
  const ownerId = await revokePersonalApiKey(parsed, user.id, user.role === "admin");
  await audit("api_key.revoked", "api_key", parsed, { ownerId });
}

export async function revokeSessionAction(id: string) {
  const user = await actor();
  const parsed = z.string().uuid().parse(id);
  const revoked = await revokeDeviceSession(parsed, user);
  await audit("session.revoked", "session", revoked.sessionId, { userId: revoked.userId });
  return revoked;
}

export async function revokeOtherSessionsAction() {
  const user = await actor();
  const session = await getAccountSession();
  if (!session) throw new Error("You need a session before changing the workspace.");
  const count = await revokeOtherDeviceSessions(user.id, session.sessionId);
  await audit("session.revoked", "user", user.id, { others: count });
  return count;
}

export async function loadAdminSecurityAction() {
  await requireAdmin();
  const [settings, adoption, ttl] = await Promise.all([getWorkspaceSettings(), passkeyAdoption(), effectiveSessionTtlSeconds()]);
  return { sessionTtlSeconds: settings.sessionTtlSeconds, effectiveTtl: ttl, allowMemberApiKeys: settings.allowMemberApiKeys, adoption };
}

export async function saveAdminSecurityAction(input: { sessionTtlSeconds: number | null; allowMemberApiKeys: boolean }) {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      sessionTtlSeconds: z.number().int().nullable(),
      allowMemberApiKeys: z.boolean(),
    })
    .parse(input);
  const saved = await updateSecurityPolicy({ ...parsed, updatedBy: admin.id });
  await audit("workspace.updated", "workspace", "security", { sessionTtlSeconds: saved.sessionTtlSeconds, allowMemberApiKeys: saved.allowMemberApiKeys });
  return { sessionTtlSeconds: saved.sessionTtlSeconds, allowMemberApiKeys: saved.allowMemberApiKeys };
}

export async function revokeAllSessionsAction() {
  const admin = await requireAdmin();
  const count = await revokeEverySession();
  await audit("session.revoked", "workspace", "all", { count, by: admin.id });
  return count;
}
