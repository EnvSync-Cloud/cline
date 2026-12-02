import { getIssueById } from "@cline/db";
import { recordAudit } from "../fanout.js";
import { createIssueFromExternal } from "./issue-notes.js";
import { safeFetch, verifyHmac } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

export type TriggerRule = { event: "issue.created" | "issue.completed" | "issue.assigned"; taskId: string; filter?: string };

const EVENTS = new Set(["issue.created", "issue.completed", "issue.assigned"]);

export function parseTriggerRules(meta: Record<string, unknown>): TriggerRule[] {
  const raw = meta.rules;
  if (!Array.isArray(raw)) return [];
  const rules: TriggerRule[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as { event?: unknown; taskId?: unknown; filter?: unknown };
    const event = String(row.event ?? "");
    const taskId = String(row.taskId ?? "").trim();
    if (!EVENTS.has(event) || !taskId) continue;
    const filter = typeof row.filter === "string" ? row.filter.trim() : "";
    rules.push({ event: event as TriggerRule["event"], taskId, filter: filter || undefined });
  }
  return rules;
}

function apiBase(meta: Record<string, unknown>): string {
  const raw = String(meta.baseUrl || "https://api.trigger.dev").trim();
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.hostname !== "api.trigger.dev") throw new Error("Trigger.dev base URL must be https://api.trigger.dev.");
  return url.origin;
}

export async function triggerTask(apiKey: string, base: string, taskId: string, payload: unknown): Promise<void> {
  const response = await safeFetch(`${base}/api/v1/tasks/${encodeURIComponent(taskId)}/trigger`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ payload }),
  });
  if (!response.ok) throw new Error(`Trigger.dev task trigger failed (${response.status}).`);
}

export async function runTriggerRules(input: { event: string; issueId: string; secrets: Record<string, string>; meta: Record<string, unknown> }): Promise<void> {
  const rules = parseTriggerRules(input.meta).filter((rule) => rule.event === input.event);
  if (rules.length === 0) return;
  const issue = await getIssueById(input.issueId);
  if (!issue) return;
  const key = input.secrets.apiKey ?? "";
  const base = apiBase(input.meta);
  for (const rule of rules) {
    if (rule.filter && !`${issue.title} ${issue.state}`.toLowerCase().includes(rule.filter.toLowerCase())) continue;
    await triggerTask(key, base, rule.taskId, { event: input.event, issueId: issue.id, title: issue.title, state: issue.state, assigneeId: issue.assigneeId });
  }
  await recordAudit({ action: "triggerdev.rules", entityType: "issue", entityId: input.issueId, metadata: { event: input.event, rules: rules.length } });
}

export const triggerdevProvider: ProviderDefinition = {
  id: "triggerdev",
  slug: "triggerdev",
  label: "Trigger.dev",
  category: "Automations",
  description: "Run Trigger.dev tasks from Cline issue events and open an issue when a run or deployment fails.",
  authType: "api_key",
  docsUrl: "https://trigger.dev/docs/management/overview",
  fields: [
    { key: "apiKey", label: "Secret key", secret: true, required: true, placeholder: "tr_dev_…", help: "tr_dev_, tr_prod_, or tr_sec_ secret key. Sent as Bearer." },
    { key: "projectRef", label: "Project ref", secret: false, required: true, placeholder: "proj_…" },
    { key: "baseUrl", label: "API base URL", secret: false, required: false, placeholder: "https://api.trigger.dev", help: "Defaults to https://api.trigger.dev." },
    { key: "webhookSigningSecret", label: "Alert webhook secret", secret: true, required: true, help: "Shared secret. Cline verifies header x-trigger-signature as hex HMAC-SHA256 of the raw body." },
  ],
  capabilities: ["read", "write", "webhook"],
  webhook: {
    signature: "hmac-sha256",
    header: "x-trigger-signature",
    events: ["run.failed", "deployment.failed"],
    userProvidedSecret: true,
    instructions: "Send Trigger.dev alert webhooks here. Signature header is x-trigger-signature: hex HMAC-SHA256 of the raw request body using the shared secret you paste above. Failed runs become one Cline issue per run id.",
  },
  async test(ctx) {
    const key = ctx.secrets.apiKey?.trim() ?? "";
    if (!/^tr_(dev|prod|sec)_/.test(key)) return { ok: false, message: "API key must start with tr_dev_, tr_prod_, or tr_sec_." };
    const project = String(ctx.meta.projectRef ?? "");
    if (!project.startsWith("proj_")) return { ok: false, message: "Project ref must start with proj_." };
    let base: string;
    try {
      base = apiBase(ctx.meta);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Invalid base URL." };
    }
    const response = await safeFetch(`${base}/api/v1/runs?page[size]=1`, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" } });
    if (!response.ok) return { ok: false, message: `Trigger.dev rejected the key (${response.status}).` };
    return { ok: true, message: "Trigger.dev API key works." };
  },
  async handleWebhook(ctx) {
    const secret = ctx.secrets.webhookSigningSecret || ctx.webhookSecret || "";
    const header = ctx.headers["x-trigger-signature"];
    if (!verifyHmac(ctx.rawBody, header, secret, "sha256")) return { handled: false, message: "Trigger.dev signature mismatch." };
    const body = (ctx.payload ?? {}) as { type?: string; event?: string; run?: { id?: string; taskIdentifier?: string; error?: { message?: string } }; id?: string; taskIdentifier?: string; error?: { message?: string } | string };
    const type = body.type || body.event || ctx.event;
    if (type !== "run.failed" && type !== "deployment.failed") return { handled: true, message: "Ignored event." };
    const runId = body.run?.id || body.id || "";
    if (!runId) return { handled: false, message: "Missing run id." };
    const taskId = body.run?.taskIdentifier || body.taskIdentifier || "task";
    const error = typeof body.error === "string" ? body.error : body.run?.error?.message || (typeof body.error === "object" ? body.error?.message : "") || "failed";
    const created = await createIssueFromExternal({
      provider: "triggerdev",
      externalId: runId,
      externalUrl: `https://cloud.trigger.dev/projects/${String(ctx.meta.projectRef || "")}/runs/${runId}`,
      title: `${taskId}: ${error}`.slice(0, 240),
      description: `Trigger.dev ${type} for run ${runId}.`,
      labels: ["trigger.dev"],
      kind: "error",
    });
    await recordAudit({ action: "triggerdev.webhook", entityType: "integration", entityId: "triggerdev", metadata: { type, runId, issueId: created.id } });
    return { handled: true, issueIds: [created.id] };
  },
  async onIssueEvent(ctx) {
    await runTriggerRules({ event: "issue.completed", issueId: ctx.issueId, secrets: ctx.secrets, meta: ctx.meta });
  },
};
