import { timingSafeEqual } from "node:crypto";
import { applyExternalStateTransition, findIssueByExternalKey } from "@cline/db";
import { recordAudit } from "../fanout.js";
import { createIssueFromExternal, recordInboxSafe } from "./issue-notes.js";
import { safeFetch } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

const SITES = new Set(["datadoghq.com", "us3.datadoghq.com", "us5.datadoghq.com", "datadoghq.eu", "ap1.datadoghq.com", "ddog-gov.com"]);

function siteOf(secrets: Record<string, string>, meta: Record<string, unknown>): string {
  const site = String(meta.site || secrets.site || "datadoghq.com");
  if (!SITES.has(site)) throw new Error("Unknown Datadog site.");
  return site;
}

async function dd(site: string, path: string, apiKey: string, appKey?: string): Promise<Response> {
  const headers: Record<string, string> = { "DD-API-KEY": apiKey, Accept: "application/json" };
  if (appKey) headers["DD-APPLICATION-KEY"] = appKey;
  return safeFetch(`https://api.${site}${path}`, { headers });
}

export async function listMonitors(secrets: Record<string, string>, meta: Record<string, unknown>): Promise<unknown> {
  const response = await dd(siteOf(secrets, meta), "/api/v1/monitor", secrets.apiKey, secrets.appKey);
  if (!response.ok) throw new Error(`Datadog monitors failed (${response.status}).`);
  return response.json();
}

export async function muteMonitor(secrets: Record<string, string>, meta: Record<string, unknown>, monitorId: string): Promise<void> {
  const response = await dd(siteOf(secrets, meta), `/api/v1/monitor/${encodeURIComponent(monitorId)}/mute`, secrets.apiKey, secrets.appKey);
  if (!response.ok && response.status !== 404) {
    await response.text().catch(() => "");
  }
}

export function datadogCaseUrl(site: string, caseId: string): string {
  const host = SITES.has(site) ? site : "datadoghq.com";
  return `https://app.${host}/cases/${encodeURIComponent(caseId)}`;
}

function tokensEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length || left.length === 0) return false;
  return timingSafeEqual(left, right);
}

const PAYLOAD = `{
  "alert_id": "$ALERT_ID",
  "title": "$ALERT_TITLE",
  "status": "$ALERT_STATUS",
  "link": "$LINK",
  "transition": "$ALERT_TRANSITION"
}`;

export const datadogProvider: ProviderDefinition = {
  id: "datadog",
  slug: "datadog",
  label: "Datadog",
  category: "Observability",
  description: "Validate API keys, list monitors, and open Cline issues from Datadog webhooks. muteMonitor is best-effort.",
  authType: "api_key",
  docsUrl: "https://docs.datadoghq.com/api/latest/authentication/",
  fields: [
    { key: "apiKey", label: "API key", secret: true, required: true },
    { key: "appKey", label: "Application key", secret: true, required: true },
    {
      key: "site",
      label: "Site",
      secret: false,
      required: true,
      kind: "select",
      options: [...SITES].map((value) => ({ value, label: value })),
    },
  ],
  capabilities: ["read", "webhook"],
  webhook: {
    signature: "token",
    header: "x-cline-signature",
    events: ["Triggered", "Warn", "Recovered"],
    instructions: `In Datadog, add a Webhooks integration endpoint pointing at this URL. Set a custom header X-Cline-Signature (or Authorization) to this integration's webhook secret. Payload template:\n${PAYLOAD}`,
  },
  async test(ctx) {
    const apiKey = ctx.secrets.apiKey?.trim();
    const appKey = ctx.secrets.appKey?.trim();
    if (!apiKey || !appKey) return { ok: false, message: "API key and application key are required." };
    let site: string;
    try {
      site = siteOf(ctx.secrets, ctx.meta);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Bad site." };
    }
    const validate = await dd(site, "/api/v1/validate", apiKey);
    if (!validate.ok) return { ok: false, message: `Datadog rejected the API key (${validate.status}).` };
    const monitors = await dd(site, "/api/v1/monitor?page_size=1", apiKey, appKey);
    if (!monitors.ok) return { ok: false, message: `Datadog rejected the application key (${monitors.status}).` };
    return { ok: true, message: `Datadog ${site} keys are valid.` };
  },
  async handleWebhook(ctx) {
    const header = ctx.headers["x-cline-signature"] || ctx.headers["authorization"] || "";
    const presented = header.replace(/^Bearer\s+/i, "").trim();
    const secret = ctx.webhookSecret || "";
    if (!tokensEqual(presented, secret)) return { handled: false, message: "Signature mismatch." };
    const body = (ctx.payload ?? {}) as { alert_id?: string; title?: string; status?: string; link?: string; transition?: string };
    const status = (body.status || body.transition || "").toLowerCase();
    const externalId = String(body.alert_id || body.title || "alert");
    if (status.includes("recover")) {
      const existing = await findIssueByExternalKey(`datadog:${externalId}`);
      if (existing) {
        await recordInboxSafe(existing.id, `Datadog recovered: ${body.title || externalId}${body.link ? ` ${body.link}` : ""}`);
        await applyExternalStateTransition(existing.id, "Done");
        await recordAudit({ action: "datadog.webhook", entityType: "integration", entityId: "datadog", metadata: { status: "recovered", issueId: existing.id } });
        return { handled: true, issueIds: [existing.id] };
      }
      return { handled: true, message: "Recovered with no matching issue." };
    }
    if (!status.includes("trigger") && !status.includes("warn") && status !== "alert") {
      return { handled: true, message: "Ignored status." };
    }
    const created = await createIssueFromExternal({
      provider: "datadog",
      externalId,
      externalUrl: body.link,
      title: body.title || `Datadog ${externalId}`,
      description: body.link || undefined,
      priority: status.includes("warn") ? "medium" : "high",
      labels: ["datadog"],
    });
    await recordAudit({ action: "datadog.webhook", entityType: "integration", entityId: "datadog", metadata: { status, issueId: created.id, created: created.created } });
    return { handled: true, issueIds: [created.id] };
  },
};

