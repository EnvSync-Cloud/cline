import { randomUUID } from "node:crypto";
import { getIssueById, registerIssueMutationHook } from "@cline/db";
import { isAmqpEnabled, publishOutbound, registerOutboundHandler, type WebhookEnvelope } from "../rabbitmq.js";
import { getProvider, listProviders } from "./registry.js";
import { loadCredentials, resolveExternalOnIssueClose } from "./shared.js";
import { installDiscordOutbound, notifyDiscordIssue } from "./discord.js";
import { runTriggerRules } from "./triggerdev.js";
import { scheduleAirtableUpsert } from "./airtable.js";

let installed = false;

async function dispatchOutbound(envelope: WebhookEnvelope): Promise<void> {
  const issueId = typeof envelope.payload === "object" && envelope.payload && "issueId" in envelope.payload ? String((envelope.payload as { issueId: unknown }).issueId) : "";
  if (!issueId) return;
  if (envelope.event === "issue.completed") await resolveExternalOnIssueClose(issueId);
  if (envelope.event === "issue.created" || envelope.event === "issue.completed" || envelope.event === "issue.assigned") {
    const airtable = await loadCredentials("airtable");
    if (airtable) scheduleAirtableUpsert(issueId);
  }
  if (envelope.event === "issue.created" || envelope.event === "issue.assigned") {
    const creds = await loadCredentials("triggerdev");
    if (creds) await runTriggerRules({ event: envelope.event, issueId, secrets: creds.secrets, meta: creds.meta });
  }
}

export function installIntegrationOutbound(): void {
  if (installed) return;
  installed = true;
  registerOutboundHandler("integration", dispatchOutbound);
  installDiscordOutbound();
  registerIssueMutationHook(async (issueId) => {
    const issue = await getIssueById(issueId);
    if (!issue) return;
    const created = Math.abs(Date.parse(issue.updatedAt) - Date.parse(issue.createdAt)) < 2000;
    const event = issue.state === "Done" ? "issue.completed" : created ? "issue.created" : issue.assigneeId ? "issue.assigned" : "issue.updated";
    if (event === "issue.updated") {
      const airtable = await loadCredentials("airtable");
      if (airtable) scheduleAirtableUpsert(issueId);
      return;
    }
    const envelope: WebhookEnvelope = {
      id: randomUUID(),
      kind: "outbound",
      provider: "integration",
      event,
      receivedAt: new Date().toISOString(),
      attempts: 0,
      payload: { issueId, title: issue.title, body: `${issue.teamKey ?? "CLN"}-${issue.teamNumber ?? issue.number} ${issue.title}`, url: undefined },
      route: "integration",
    };
    const discord: WebhookEnvelope = { ...envelope, id: randomUUID(), provider: "discord", route: "discord" };
    if (isAmqpEnabled()) {
      await publishOutbound("integration", envelope);
      await publishOutbound("discord", discord);
      return;
    }
    await dispatchOutbound(envelope);
    await notifyDiscordIssue(discord);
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
