import { randomUUID } from "node:crypto";
import { getIssueById, registerIssueMutationHook } from "@cline/db";
import { isAmqpEnabled, publishOutbound, registerOutboundHandler, type WebhookEnvelope } from "../rabbitmq.js";
import { getProvider, listProviders } from "./registry.js";
import { loadCredentials, resolveExternalOnIssueClose } from "./shared.js";

let installed = false;

async function dispatchOutbound(envelope: WebhookEnvelope): Promise<void> {
  const issueId = typeof envelope.payload === "object" && envelope.payload && "issueId" in envelope.payload ? String((envelope.payload as { issueId: unknown }).issueId) : "";
  if (!issueId) return;
  await resolveExternalOnIssueClose(issueId);
}

export function installIntegrationOutbound(): void {
  if (installed) return;
  installed = true;
  registerOutboundHandler("integration", dispatchOutbound);
  registerIssueMutationHook(async (issueId) => {
    const issue = await getIssueById(issueId);
    if (!issue || issue.state !== "Done") return;
    const envelope: WebhookEnvelope = {
      id: randomUUID(),
      kind: "outbound",
      provider: "integration",
      event: "issue.completed",
      receivedAt: new Date().toISOString(),
      attempts: 0,
      payload: { issueId },
      route: "integration",
    };
    if (isAmqpEnabled()) {
      const published = await publishOutbound("integration", envelope);
      if (published.ok) return;
    }
    await dispatchOutbound(envelope);
  });
}

export async function dispatchInbound(provider: string, event: string, payload: unknown, meta?: { rawBody?: string; headers?: Record<string, string> }): Promise<void> {
  const definition = getProvider(provider);
  if (!definition?.handleWebhook) return;
  const creds = await loadCredentials(definition.id);
  if (!creds) return;
  await definition.handleWebhook({
    event,
    payload,
    rawBody: meta?.rawBody ?? JSON.stringify(payload ?? {}),
    headers: meta?.headers ?? {},
    secrets: creds.secrets,
    meta: creds.meta,
    webhookSecret: creds.webhookSecret,
  });
}

export function providerSlugs(): string[] {
  return listProviders().map((provider) => provider.slug);
}
