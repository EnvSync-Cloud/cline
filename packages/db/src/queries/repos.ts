import type { IntegrationProvider, IntegrationScope, SyncDirection } from "@cline/config";
import { INTEGRATION_PROVIDERS, SYNC_DIRECTIONS } from "@cline/config";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { users } from "../schema/auth.js";
import { integrationConnections } from "../schema/integrations.js";
import { repos } from "../schema/repos.js";

export type RepoRecord = {
  id: string;
  fullName: string;
  defaultBranch: string;
  connectionId: string | null;
  teamId: string | null;
  boardId: string | null;
  projectId: string | null;
  syncEnabled: boolean;
  syncDirection: SyncDirection;
  hasWebhookSecret: boolean;
  lastSyncedAt: string | null;
};

export type IntegrationRecord = {
  id: string;
  provider: IntegrationProvider;
  scope: IntegrationScope;
  userId: string | null;
  externalLogin: string | null;
  status: string;
  hasAccess: boolean;
  createdAt: string;
};

function toRepo(row: typeof repos.$inferSelect): RepoRecord {
  const direction = SYNC_DIRECTIONS.includes(row.syncDirection) ? row.syncDirection : "inbound";
  return {
    id: row.id,
    fullName: row.fullName,
    defaultBranch: row.defaultBranch,
    connectionId: row.connectionId,
    teamId: row.teamId,
    boardId: row.boardId,
    projectId: row.projectId,
    syncEnabled: row.syncEnabled,
    syncDirection: direction,
    hasWebhookSecret: Boolean(row.webhookSecretEnc),
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
  };
}

export async function listRepos(): Promise<RepoRecord[]> {
  const rows = await getDb().select().from(repos).orderBy(asc(repos.fullName));
  return rows.map(toRepo);
}

export async function getRepoByFullName(fullName: string): Promise<(RepoRecord & { webhookSecretEnc: string | null; connectionId: string | null }) | null> {
  const [row] = await getDb().select().from(repos).where(eq(repos.fullName, fullName)).limit(1);
  if (!row) return null;
  return { ...toRepo(row), webhookSecretEnc: row.webhookSecretEnc };
}

export async function getRepoById(id: string) {
  const [row] = await getDb().select().from(repos).where(eq(repos.id, id)).limit(1);
  return row ?? null;
}

export async function saveRepo(input: {
  fullName: string;
  defaultBranch?: string;
  connectionId?: string | null;
  teamId?: string | null;
  boardId?: string | null;
  projectId?: string | null;
  syncEnabled?: boolean;
  syncDirection?: SyncDirection;
  webhookSecretEnc?: string | null;
}): Promise<RepoRecord> {
  const fullName = input.fullName.trim();
  if (!/^[^/\s]+\/[^/\s]+$/.test(fullName)) throw new Error("Use a GitHub repo like owner/name.");
  const direction = input.syncDirection && SYNC_DIRECTIONS.includes(input.syncDirection) ? input.syncDirection : "inbound";
  const [row] = await getDb()
    .insert(repos)
    .values({
      fullName,
      defaultBranch: input.defaultBranch?.trim() || "main",
      connectionId: input.connectionId ?? null,
      teamId: input.teamId ?? null,
      boardId: input.boardId ?? null,
      projectId: input.projectId ?? null,
      syncEnabled: input.syncEnabled ?? false,
      syncDirection: direction,
      webhookSecretEnc: input.webhookSecretEnc ?? null,
    })
    .onConflictDoUpdate({
      target: repos.fullName,
      set: {
        defaultBranch: input.defaultBranch?.trim() || "main",
        connectionId: input.connectionId ?? null,
        teamId: input.teamId ?? null,
        boardId: input.boardId ?? null,
        projectId: input.projectId ?? null,
        syncEnabled: input.syncEnabled ?? false,
        syncDirection: direction,
        ...(input.webhookSecretEnc !== undefined ? { webhookSecretEnc: input.webhookSecretEnc } : {}),
      },
    })
    .returning();
  if (!row) throw new Error("Failed to save the repo");
  return toRepo(row);
}

export async function touchRepoSync(id: string): Promise<void> {
  await getDb().update(repos).set({ lastSyncedAt: new Date() }).where(eq(repos.id, id));
}

function toIntegration(row: typeof integrationConnections.$inferSelect): IntegrationRecord {
  const provider = INTEGRATION_PROVIDERS.includes(row.provider) ? row.provider : "github";
  return {
    id: row.id,
    provider,
    scope: row.scope === "user" ? "user" : "workspace",
    userId: row.userId,
    externalLogin: row.externalLogin,
    status: row.status,
    hasAccess: Boolean(row.accessEnc),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listIntegrations(): Promise<IntegrationRecord[]> {
  const rows = await getDb().select().from(integrationConnections).orderBy(asc(integrationConnections.provider));
  return rows.map(toIntegration);
}

export async function getIntegration(provider: IntegrationProvider, scope: IntegrationScope = "workspace", userId?: string | null) {
  const filters = [eq(integrationConnections.provider, provider), eq(integrationConnections.scope, scope)];
  if (scope === "user" && userId) filters.push(eq(integrationConnections.userId, userId));
  const [row] = await getDb().select().from(integrationConnections).where(and(...filters)).limit(1);
  return row ?? null;
}

export async function saveIntegration(input: {
  provider: IntegrationProvider;
  scope?: IntegrationScope;
  userId?: string | null;
  externalLogin?: string | null;
  externalAccountId?: string | null;
  accessEnc?: string | null;
  refreshEnc?: string | null;
  status?: string;
  meta?: Record<string, unknown>;
}): Promise<IntegrationRecord> {
  if (!INTEGRATION_PROVIDERS.includes(input.provider)) throw new Error("Unknown integration.");
  const scope = input.scope ?? "workspace";
  const existing = await getIntegration(input.provider, scope, input.userId);
  if (existing) {
    const [row] = await getDb()
      .update(integrationConnections)
      .set({
        externalLogin: input.externalLogin ?? existing.externalLogin,
        externalAccountId: input.externalAccountId ?? existing.externalAccountId,
        accessEnc: input.accessEnc === undefined ? existing.accessEnc : input.accessEnc,
        refreshEnc: input.refreshEnc === undefined ? existing.refreshEnc : input.refreshEnc,
        status: input.status ?? existing.status,
        meta: input.meta ?? existing.meta,
      })
      .where(eq(integrationConnections.id, existing.id))
      .returning();
    if (!row) throw new Error("Failed to save the integration");
    return toIntegration(row);
  }
  const [row] = await getDb()
    .insert(integrationConnections)
    .values({
      provider: input.provider,
      scope,
      userId: input.userId ?? null,
      externalLogin: input.externalLogin ?? null,
      externalAccountId: input.externalAccountId ?? null,
      accessEnc: input.accessEnc ?? null,
      refreshEnc: input.refreshEnc ?? null,
      status: input.status ?? "connected",
      meta: input.meta ?? {},
    })
    .returning();
  if (!row) throw new Error("Failed to save the integration");
  return toIntegration(row);
}

export async function setGithubLogin(userId: string, login: string | null): Promise<void> {
  const value = login?.trim().replace(/^@/, "") || null;
  if (value && !/^[A-Za-z0-9-]+$/.test(value)) throw new Error("GitHub login can use letters, numbers, and hyphens.");
  await getDb().update(users).set({ githubLogin: value, updatedAt: new Date() }).where(eq(users.id, userId));
}

export async function disconnectIntegration(provider: IntegrationProvider, scope: IntegrationScope = "workspace"): Promise<void> {
  await getDb()
    .update(integrationConnections)
    .set({ accessEnc: null, refreshEnc: null, status: "disconnected" })
    .where(and(eq(integrationConnections.provider, provider), eq(integrationConnections.scope, scope)));
}
