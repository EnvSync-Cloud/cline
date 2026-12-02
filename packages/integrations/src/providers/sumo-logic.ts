import { timingSafeEqual } from "node:crypto";
import { applyExternalStateTransition, findIssueByExternalKey } from "@cline/db";
import { recordAudit } from "../fanout.js";
import { createIssueFromExternal, recordInboxSafe } from "./issue-notes.js";
import { safeFetch } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

const DEPLOYMENTS: Record<string, string> = {
  us1: "https://api.sumologic.com",
  us2: "https://api.us2.sumologic.com",
  eu: "https://api.eu.sumologic.com",
  au: "https://api.au.sumologic.com",
  de: "https://api.de.sumologic.com",
  jp: "https://api.jp.sumologic.com",
  ca: "https://api.ca.sumologic.com",
  in: "https://api.in.sumologic.com",
  fed: "https://api.fed.sumologic.com",
};

function baseOf(meta: Record<string, unknown>, secrets: Record<string, string>): string {
  const dep = String(meta.deployment || secrets.deployment || "us1");
  const base = DEPLOYMENTS[dep];
  if (!base) throw new Error("Unknown Sumo Logic deployment.");
  return base;
}

function authHeader(secrets: Record<string, string>): string {
  return `Basic ${Buffer.from(`${secrets.accessId}:${secrets.accessKey}`).toString("base64")}`;
}

const PAYLOAD = `{
  "name": "{{SearchName}}",
  "url": "{{SearchQueryUrl}}",
  "results": "{{NumRawResults}}",
  "range": "{{TriggerTimeRange}}",
  "threshold": "{{AlertThresholdType}}"
}`;

function tokensEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (!left.length || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function runSumoSearchJob(query: string, from: string, to: string, secrets: Record<string, string>, meta: Record<string, unknown> = {}): Promise<unknown> {
  const base = baseOf(meta, secrets);
  const headers = { Authorization: authHeader(secrets), "Content-Type": "application/json", Accept: "application/json" };
  const created = await safeFetch(`${base}/api/v1/search/jobs`, { method: "POST", headers, body: JSON.stringify({ query, from, to, timeZone: "UTC" }) });
  if (!created.ok) throw new Error(`Sumo search create failed (${created.status}).`);
  const job = (await created.json()) as { id?: string };
  if (!job.id) throw new Error("Sumo search job id missing.");
  for (let i = 0; i < 8; i += 1) {
    const status = await safeFetch(`${base}/api/v1/search/jobs/${encodeURIComponent(job.id)}`, { headers });
    if (!status.ok) throw new Error(`Sumo search status failed (${status.status}).`);
    const body = (await status.json()) as { state?: string };
    if (body.state === "DONE GATHERING RESULTS" || body.state === "CANCELLED" || body.state === "FORCE PAUSED") break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  const messages = await safeFetch(`${base}/api/v1/search/jobs/${encodeURIComponent(job.id)}/messages?offset=0&limit=20`, { headers });
  if (!messages.ok) throw new Error(`Sumo messages failed (${messages.status}).`);
  return messages.json();
}

export const sumoLogicProvider: ProviderDefinition = {
  id: "sumo_logic",
  slug: "sumo-logic",
  label: "Sumo Logic",
  category: "Observability",
  description: "Check account status and open one Cline issue per scheduled search name. runSumoSearchJob posts a search job, polls, and fetches messages.",
  authType: "api_key",
  docsUrl: "https://help.sumologic.com/docs/api/",
  fields: [
    { key: "accessId", label: "Access ID", secret: true, required: true },
    { key: "accessKey", label: "Access key", secret: true, required: true },
    {
      key: "deployment",
      label: "Deployment",
      secret: false,
      required: true,
      kind: "select",
      options: Object.keys(DEPLOYMENTS).map((value) => ({ value, label: value })),
    },
  ],
  capabilities: ["read", "webhook"],
  webhook: {
    signature: "token",
    header: "x-cline-signature",
    events: ["alert"],
    instructions: `Add a Sumo Logic Webhook connection to this URL. Set a custom header X-Cline-Signature (or Authorization) to this integration's webhook secret. Payload template:\n${PAYLOAD}`,
  },
  async test(ctx) {
    if (!ctx.secrets.accessId || !ctx.secrets.accessKey) return { ok: false, message: "Access ID and access key are required." };
    let base: string;
    try {
      base = baseOf(ctx.meta, ctx.secrets);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Bad deployment." };
    }
    const headers = { Authorization: authHeader(ctx.secrets), Accept: "application/json" };
    let response = await safeFetch(`${base}/api/v1/accountStatus`, { headers });
    if (!response.ok) response = await safeFetch(`${base}/api/v1/collectors?limit=1`, { headers });
    if (!response.ok) return { ok: false, message: `Sumo Logic rejected the credentials (${response.status}).` };
    return { ok: true, message: "Sumo Logic credentials work." };
  },
  async handleWebhook(ctx) {
    const presented = (ctx.headers["x-cline-signature"] || ctx.headers["authorization"] || "").replace(/^Bearer\s+/i, "").trim();
    if (!tokensEqual(presented, ctx.webhookSecret || "")) return { handled: false, message: "Signature mismatch." };
    const body = (ctx.payload ?? {}) as { name?: string; url?: string; results?: string; range?: string; threshold?: string };
    const name = (body.name || "sumo-alert").slice(0, 180);
    const existing = await findIssueByExternalKey(`sumo_logic:${name}`);
    if (existing) {
      await recordInboxSafe(existing.id, `Sumo Logic alert resolved/repeated for ${name}. Results: ${body.results || "n/a"}. ${body.url || ""}`.trim());
      await applyExternalStateTransition(existing.id, "Done");
      await recordAudit({ action: "sumo_logic.webhook", entityType: "integration", entityId: "sumo_logic", metadata: { name, deduped: true } });
      return { handled: true, issueIds: [existing.id], message: "Existing alert updated." };
    }
    const created = await createIssueFromExternal({
      provider: "sumo_logic",
      externalId: name,
      externalUrl: body.url,
      title: `Sumo Logic: ${name}`,
      description: [body.range, body.threshold, body.results].filter(Boolean).join("\n"),
      priority: "high",
      labels: ["sumo-logic"],
    });
    await recordAudit({ action: "sumo_logic.webhook", entityType: "integration", entityId: "sumo_logic", metadata: { name, created: true } });
    return { handled: true, issueIds: [created.id] };
  },
};
