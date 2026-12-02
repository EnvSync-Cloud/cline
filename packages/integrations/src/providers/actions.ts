import { randomBytes } from "node:crypto";
import { getEnv, INTEGRATION_PROVIDERS, type IntegrationProvider } from "@cline/config";
import { disconnectProviderConnection, getProviderConnection, getProviderStatus, listProviderStatuses, markProviderTested, setProviderWebhookSecret, upsertProviderConnection } from "@cline/db";
import { oauthSpec } from "./oauth.js";
import { getProvider, listProviders } from "./registry.js";
import type { ProviderDefinition } from "./types.js";

export function newWebhookSecret(): string {
  return randomBytes(32).toString("hex");
}

export function webhookUrl(slug: string): string {
  return `${getEnv().APP_ORIGIN}/api/webhooks/${slug}`;
}

export function splitFields(provider: ProviderDefinition, fields: Record<string, string>): { secrets: Record<string, string>; meta: Record<string, string> } {
  const secrets: Record<string, string> = {};
  const meta: Record<string, string> = {};
  for (const field of provider.fields) {
    const value = (fields[field.key] ?? "").trim();
    if (field.required && !value) throw new Error(`${field.label} is required.`);
    if (!value) continue;
    if (field.kind === "url") {
      const url = new URL(value);
      if (url.protocol !== "https:") throw new Error(`${field.label} must be https.`);
    }
    if (field.secret) secrets[field.key] = value;
    else meta[field.key] = value;
  }
  return { secrets, meta };
}

export async function connectProvider(providerId: IntegrationProvider, fields: Record<string, string>, externalLogin?: string | null) {
  const provider = getProvider(providerId);
  if (!provider) {
    const spec = oauthSpec(providerId);
    if (!spec) throw new Error("Unknown integration.");
    if (!spec.manualToken) throw new Error("Configure GOOGLE_SHEETS_CLIENT_ID to connect Google Sheets.");
    const token = (fields.token ?? fields.accessToken ?? "").trim();
    if (!token) throw new Error("token is required.");
    await upsertProviderConnection({ provider: spec.id, scope: "workspace", secrets: { token }, meta: { auth: "token" }, externalLogin: externalLogin ?? null });
    return { connected: true, webhookUrl: null, webhookSecret: null, status: await getProviderStatus(spec.id) };
  }
  if (provider.dedicatedPage && provider.fields.length === 0) throw new Error(`Configure ${provider.label} on its settings page.`);
  const { secrets, meta } = splitFields(provider, fields);
  const previous = await getProviderConnection(provider.id);
  const storedMeta: Record<string, unknown> = { ...meta };
  if (previous?.meta.rules !== undefined) storedMeta.rules = previous.meta.rules;
  const pasted = provider.webhook?.userProvidedSecret ? (fields.webhookSigningSecret ?? secrets.webhookSigningSecret ?? "").trim() : "";
  if (provider.webhook?.userProvidedSecret && !pasted) throw new Error("Paste the vendor webhook signing secret.");
  const webhookSecret = provider.webhook ? (pasted || newWebhookSecret()) : null;
  await upsertProviderConnection({
    provider: provider.id,
    scope: "workspace",
    secrets,
    meta: storedMeta,
    webhookSecret,
    externalLogin: externalLogin ?? null,
  });
  const status = await getProviderStatus(provider.id);
  return {
    connected: true,
    webhookUrl: provider.webhook ? webhookUrl(provider.slug) : null,
    webhookSecret,
    status,
  };
}

export async function testProvider(providerId: IntegrationProvider) {
  const provider = getProvider(providerId);
  if (!provider) throw new Error("Unknown integration.");
  const row = await getProviderConnection(provider.id);
  if (!row || row.status === "disconnected") throw new Error("Integration is not connected.");
  const meta = { ...row.meta };
  delete meta.webhookSecretEnc;
  const result = await provider.test({ secrets: row.secrets, meta });
  await markProviderTested(provider.id, { ok: result.ok, message: result.message });
  return result;
}

export async function disconnectProvider(providerId: IntegrationProvider) {
  if (!INTEGRATION_PROVIDERS.includes(providerId)) throw new Error("Unknown integration.");
  await disconnectProviderConnection(providerId);
  return { connected: false };
}

export async function rotateProviderWebhookSecret(providerId: IntegrationProvider) {
  const provider = getProvider(providerId);
  if (!provider) throw new Error("Unknown integration.");
  if (!provider.webhook) throw new Error("This integration has no webhook secret.");
  const secret = newWebhookSecret();
  await setProviderWebhookSecret(provider.id, secret);
  return { webhookUrl: webhookUrl(provider.slug), webhookSecret: secret };
}

export async function providerCatalog() {
  const statuses = await listProviderStatuses();
  const byId = new Map(statuses.map((status) => [status.provider, status]));
  const { analyticsStatus } = await import("../posthog.js");
  const posthog = analyticsStatus();
  return listProviders().map((provider) => {
    const stored = byId.get(provider.id) ?? null;
    const status = provider.id === "posthog"
      ? {
          provider: "posthog" as const,
          connected: posthog.queryConfigured || posthog.clientConfigured,
          status: posthog.queryConfigured || posthog.clientConfigured ? "connected" : "disconnected",
          externalLogin: posthog.projectId,
          masked: {},
          meta: { source: "env", missing: posthog.missing },
          lastTestedAt: stored?.lastTestedAt ?? null,
          lastTestOk: stored?.lastTestOk ?? null,
          lastTestMessage: stored?.lastTestMessage ?? (posthog.queryConfigured ? "Configured from environment." : null),
        }
      : stored;
    return {
    id: provider.id,
    slug: provider.slug,
    label: provider.label,
    category: provider.category,
    description: provider.description,
    authType: provider.authType,
    docsUrl: provider.docsUrl,
    fields: provider.fields.map((field) => ({ ...field })),
    capabilities: provider.capabilities,
    webhook: provider.webhook ? { header: provider.webhook.header, signature: provider.webhook.signature, events: provider.webhook.events, instructions: provider.webhook.instructions, url: webhookUrl(provider.slug), userProvidedSecret: Boolean(provider.webhook.userProvidedSecret) } : null,
    dedicatedPage: provider.dedicatedPage ?? null,
    status,
  };
  });
}
