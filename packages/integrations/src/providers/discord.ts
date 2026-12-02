import { listProjectWebhooks } from "@cline/db";
import { recordAudit } from "../fanout.js";
import { sendProjectEvent } from "../discord.js";
import { registerOutboundHandler, type WebhookEnvelope } from "../rabbitmq.js";
import { safeFetch } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

const DISCORD = "https://discord.com/api/v10";

function assertDiscordUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.hostname !== "discord.com" || !url.pathname.startsWith("/api/webhooks/")) {
    throw new Error("Webhook URL must be https://discord.com/api/webhooks/…");
  }
  return url;
}

export async function sendDiscordTest(input: { botToken?: string; webhookUrl?: string; channelId?: string }): Promise<{ ok: boolean; message: string }> {
  const content = "Test message from Cline.";
  if (input.webhookUrl) {
    const url = assertDiscordUrl(input.webhookUrl);
    await sendProjectEvent(url.toString(), { project: "Cline", kind: "test", body: content, to: "Test" });
    return { ok: true, message: "Sent a test message to the webhook." };
  }
  if (input.botToken && input.channelId) {
    const response = await safeFetch(`${DISCORD}/channels/${encodeURIComponent(input.channelId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bot ${input.botToken}`, "content-type": "application/json" },
      body: JSON.stringify({ content }),
    });
    if (!response.ok) return { ok: false, message: `Discord rejected the message (${response.status}).` };
    return { ok: true, message: "Sent a test message to the channel." };
  }
  return { ok: false, message: "Add a webhook URL or a bot token plus channel id." };
}

let discordOutbound = false;

export async function notifyDiscordIssue(envelope: WebhookEnvelope): Promise<void> {
  const { loadCredentials } = await import("./shared.js");
  const creds = await loadCredentials("discord");
  const url = creds?.secrets.defaultWebhookUrl || process.env.DISCORD_WEBHOOK_URL || "";
  if (!url) return;
  const payload = (envelope.payload ?? {}) as { title?: string; body?: string; url?: string; issueId?: string };
  await sendProjectEvent(url, { project: payload.title || "Cline issue", kind: envelope.event, body: payload.body || envelope.event, url: payload.url });
  await recordAudit({ action: "discord.issue_notify", entityType: "issue", entityId: payload.issueId ?? null, metadata: { event: envelope.event } });
}

export function installDiscordOutbound(): void {
  if (discordOutbound) return;
  discordOutbound = true;
  registerOutboundHandler("discord", notifyDiscordIssue);
}

export const discordProvider: ProviderDefinition = {
  id: "discord",
  slug: "discord",
  label: "Discord",
  category: "Collaboration",
  description: "Send issue updates to a Discord channel. Inbound Discord interactions (slash commands and components) are not supported. Project status webhooks stay on Settings → Projects → Updates.",
  authType: "webhook",
  docsUrl: "https://discord.com/developers/docs/resources/webhook",
  fields: [
    { key: "botToken", label: "Bot token", secret: true, required: false, help: "Optional. Used as Authorization: Bot <token> against https://discord.com/api/v10." },
    { key: "defaultWebhookUrl", label: "Default webhook URL", secret: true, required: false, help: "Optional. Issue updates post here. DISCORD_WEBHOOK_URL still works as a fallback." },
    { key: "channelId", label: "Channel id", secret: false, required: false },
    { key: "applicationId", label: "Application id", secret: false, required: false },
  ],
  capabilities: ["write"],
  async test(ctx) {
    const token = ctx.secrets.botToken?.trim();
    if (token) {
      const response = await safeFetch(`${DISCORD}/users/@me`, { headers: { Authorization: `Bot ${token}` } });
      if (!response.ok) return { ok: false, message: `Discord rejected the bot token (${response.status}).` };
      return { ok: true, message: "Discord bot token works." };
    }
    const webhook = ctx.secrets.defaultWebhookUrl?.trim();
    if (webhook) {
      let url: URL;
      try {
        url = assertDiscordUrl(webhook);
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : "Invalid webhook URL." };
      }
      const response = await safeFetch(url.toString(), { method: "GET" });
      if (!response.ok) return { ok: false, message: `Discord webhook lookup failed (${response.status}).` };
      return { ok: true, message: "Discord webhook URL is valid." };
    }
    if (process.env.DISCORD_WEBHOOK_URL) return { ok: true, message: "Using DISCORD_WEBHOOK_URL from the environment." };
    return { ok: false, message: "Add a bot token or a webhook URL." };
  },
};

export async function discordProjectHooks(): Promise<{ id: string; projectId: string | null; enabled: boolean; events: string[] }[]> {
  const rows = await listProjectWebhooks();
  return rows.map((row) => ({ id: row.id, projectId: row.projectId, enabled: row.enabled, events: row.events }));
}
