import type { IntegrationProvider } from "@cline/config";
import { INTEGRATION_PROVIDERS } from "@cline/config";
import { decryptSecret, encryptSecret } from "@cline/helpers";
import { and, eq } from "drizzle-orm";
import { getDb } from "../client.js";
import { integrationConnections } from "../schema/integrations.js";

export type ProviderSecrets = Record<string, string>;

export type ProviderConnectionRow = {
  id: string;
  provider: IntegrationProvider;
  status: string;
  externalAccountId: string | null;
  externalLogin: string | null;
  secrets: ProviderSecrets;
  meta: Record<string, unknown>;
  webhookSecret: string | null;
};

export type ProviderStatusView = {
  provider: IntegrationProvider;
  connected: boolean;
  status: string;
  externalLogin: string | null;
  masked: Record<string, string>;
  meta: Record<string, unknown>;
  lastTestedAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
};

function asProvider(value: string): IntegrationProvider | null {
  return INTEGRATION_PROVIDERS.includes(value as IntegrationProvider) ? (value as IntegrationProvider) : null;
}

function asMeta(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? { ...(value as Record<string, unknown>) } : {};
}

function publicMeta(meta: Record<string, unknown>): Record<string, unknown> {
  const next = { ...meta };
  delete next.webhookSecretEnc;
  delete next.lastTestedAt;
  delete next.lastTestOk;
  delete next.lastTestMessage;
  return next;
}

function maskSecret(value: string): string {
  const tail = value.slice(-4);
  return `••••${tail}`;
}

function readSecrets(accessEnc: string | null): ProviderSecrets {
  if (!accessEnc) return {};
  try {
    const parsed = JSON.parse(decryptSecret(accessEnc)) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const secrets: ProviderSecrets = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") secrets[key] = value;
    }
    return secrets;
  } catch {
    return {};
  }
}

export async function getProviderConnection(provider: IntegrationProvider): Promise<ProviderConnectionRow | null> {
  const [row] = await getDb()
    .select()
    .from(integrationConnections)
    .where(and(eq(integrationConnections.provider, provider), eq(integrationConnections.scope, "workspace")))
    .limit(1);
  if (!row) return null;
  const meta = asMeta(row.meta);
  let webhookSecret: string | null = null;
  if (typeof meta.webhookSecretEnc === "string" && meta.webhookSecretEnc) {
    try {
      webhookSecret = decryptSecret(meta.webhookSecretEnc);
    } catch {
      webhookSecret = null;
    }
  }
  return {
    id: row.id,
    provider,
    status: row.status,
    externalAccountId: row.externalAccountId,
    externalLogin: row.externalLogin,
    secrets: readSecrets(row.accessEnc),
    meta,
    webhookSecret,
  };
}

export async function upsertProviderConnection(input: {
  provider: IntegrationProvider;
  scope?: "workspace";
  externalAccountId?: string | null;
  externalLogin?: string | null;
  secrets: ProviderSecrets;
  meta?: Record<string, unknown>;
  webhookSecret?: string | null;
}): Promise<ProviderConnectionRow> {
  if (!INTEGRATION_PROVIDERS.includes(input.provider)) throw new Error("Unknown integration.");
  const existing = await getProviderConnection(input.provider);
  const meta = { ...(input.meta ?? {}) };
  if (input.webhookSecret) meta.webhookSecretEnc = encryptSecret(input.webhookSecret);
  else if (existing && typeof existing.meta.webhookSecretEnc === "string") meta.webhookSecretEnc = existing.meta.webhookSecretEnc;
  const accessEnc = encryptSecret(JSON.stringify(input.secrets));
  const db = getDb();
  if (existing) {
    await db
      .update(integrationConnections)
      .set({
        externalAccountId: input.externalAccountId ?? existing.externalAccountId,
        externalLogin: input.externalLogin ?? existing.externalLogin,
        accessEnc,
        status: "connected",
        meta,
      })
      .where(eq(integrationConnections.id, existing.id));
  } else {
    await db.insert(integrationConnections).values({
      provider: input.provider,
      scope: "workspace",
      externalAccountId: input.externalAccountId ?? null,
      externalLogin: input.externalLogin ?? null,
      accessEnc,
      status: "connected",
      meta,
    });
  }
  const saved = await getProviderConnection(input.provider);
  if (!saved) throw new Error("Failed to save the integration");
  return saved;
}

export async function disconnectProviderConnection(provider: IntegrationProvider): Promise<void> {
  await getDb()
    .update(integrationConnections)
    .set({ accessEnc: null, refreshEnc: null, status: "disconnected", meta: {} })
    .where(and(eq(integrationConnections.provider, provider), eq(integrationConnections.scope, "workspace")));
}

export async function markProviderTested(provider: IntegrationProvider, result: { ok: boolean; message: string }): Promise<void> {
  const existing = await getProviderConnection(provider);
  if (!existing) throw new Error("Integration is not connected.");
  const meta = {
    ...existing.meta,
    lastTestedAt: new Date().toISOString(),
    lastTestOk: result.ok,
    lastTestMessage: result.message.slice(0, 500),
  };
  await getDb().update(integrationConnections).set({ meta, status: existing.status }).where(eq(integrationConnections.id, existing.id));
}

export async function setProviderWebhookSecret(provider: IntegrationProvider, webhookSecret: string): Promise<void> {
  const existing = await getProviderConnection(provider);
  if (!existing) throw new Error("Integration is not connected.");
  const meta = { ...existing.meta, webhookSecretEnc: encryptSecret(webhookSecret) };
  await getDb().update(integrationConnections).set({ meta }).where(eq(integrationConnections.id, existing.id));
}

function toStatus(provider: IntegrationProvider, row: { status: string; externalLogin: string | null; accessEnc: string | null; meta: unknown } | null): ProviderStatusView {
  const meta = asMeta(row?.meta);
  const secrets = row ? readSecrets(row.accessEnc) : {};
  const masked: Record<string, string> = {};
  for (const [key, value] of Object.entries(secrets)) masked[key] = maskSecret(value);
  const connected = Boolean(row && row.status !== "disconnected" && row.accessEnc);
  return {
    provider,
    connected,
    status: row?.status ?? "disconnected",
    externalLogin: row?.externalLogin ?? null,
    masked,
    meta: publicMeta(meta),
    lastTestedAt: typeof meta.lastTestedAt === "string" ? meta.lastTestedAt : null,
    lastTestOk: typeof meta.lastTestOk === "boolean" ? meta.lastTestOk : null,
    lastTestMessage: typeof meta.lastTestMessage === "string" ? meta.lastTestMessage : null,
  };
}

export async function listProviderStatuses(): Promise<ProviderStatusView[]> {
  const rows = await getDb().select().from(integrationConnections).where(eq(integrationConnections.scope, "workspace"));
  const byProvider = new Map<string, (typeof rows)[number]>();
  for (const row of rows) byProvider.set(row.provider, row);
  return INTEGRATION_PROVIDERS.map((provider) => toStatus(provider, byProvider.get(provider) ?? null));
}

export async function getProviderStatus(provider: IntegrationProvider): Promise<ProviderStatusView> {
  const row = await getProviderConnection(provider);
  if (!row) return toStatus(provider, null);
  const [stored] = await getDb().select().from(integrationConnections).where(eq(integrationConnections.id, row.id)).limit(1);
  return toStatus(provider, stored ?? null);
}

export function parseIntegrationProvider(value: string): IntegrationProvider | null {
  return asProvider(value);
}
