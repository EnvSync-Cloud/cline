import { createHmac, timingSafeEqual } from "node:crypto";
import { listIssues, logDeliveryFailure } from "@cline/db";
import { recordAudit } from "../fanout.js";
import { loadCredentials, safeFetch } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

const API = "https://api.airtable.com";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function verifyAirtableMac(raw: string, header: string | null | undefined, macSecretBase64: string): boolean {
  if (!header || !macSecretBase64) return false;
  let key: Buffer;
  try {
    key = Buffer.from(macSecretBase64, "base64");
  } catch {
    return false;
  }
  if (!key.length) return false;
  const expected = createHmac("sha256", key).update(raw).digest("base64");
  const left = Buffer.from(expected);
  const right = Buffer.from(header.trim());
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function patOf(secrets: Record<string, string>): string {
  return (secrets.pat || "").trim();
}

function assertIds(pat: string, baseId: string, issuesTableId: string, projectsTableId: string): void {
  if (!/^pat[A-Za-z0-9.]{10,}$/.test(pat)) throw new Error("Personal access token must start with pat.");
  if (!/^app[A-Za-z0-9]{10,}$/.test(baseId)) throw new Error("Base id must start with app.");
  if (!/^tbl[A-Za-z0-9]{10,}$/.test(issuesTableId)) throw new Error("Issues table id must start with tbl.");
  if (projectsTableId && !/^tbl[A-Za-z0-9]{10,}$/.test(projectsTableId)) throw new Error("Projects table id must start with tbl.");
}

async function airtable(pat: string, path: string, init: RequestInit = {}, attempt = 0): Promise<Response> {
  const response = await safeFetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${pat}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  if (response.status === 429 && attempt < 5) {
    const retry = Number(response.headers.get("retry-after"));
    await sleep(Number.isFinite(retry) && retry > 0 ? retry * 1000 : 200 * (attempt + 1));
    return airtable(pat, path, init, attempt + 1);
  }
  return response;
}

export async function listAirtableRecords(tableId?: string): Promise<{ records: { id: string; fields: Record<string, unknown> }[] }> {
  const creds = await loadCredentials("airtable");
  if (!creds) throw new Error("Airtable is not connected.");
  const pat = patOf(creds.secrets);
  const baseId = String(creds.meta.baseId ?? "");
  const table = tableId || String(creds.meta.issuesTableId ?? "");
  assertIds(pat, baseId, table, "");
  const response = await airtable(pat, `/v0/${baseId}/${encodeURIComponent(table)}?maxRecords=100`);
  if (!response.ok) throw new Error(`Airtable list failed (${response.status}).`);
  const body = (await response.json()) as { records?: { id: string; fields: Record<string, unknown> }[] };
  return { records: body.records ?? [] };
}

async function upsertBatch(pat: string, baseId: string, tableId: string, records: { fields: Record<string, string> }[]): Promise<void> {
  for (let i = 0; i < records.length; i += 10) {
    const slice = records.slice(i, i + 10);
    const response = await airtable(pat, `/v0/${baseId}/${encodeURIComponent(tableId)}`, {
      method: "PATCH",
      body: JSON.stringify({ performUpsert: { fieldsToMergeOn: ["Cline ID"] }, records: slice }),
    });
    if (!response.ok) throw new Error(`Airtable upsert failed (${response.status}).`);
    await sleep(200);
  }
}

export async function syncIssuesToAirtable(): Promise<{ issues: number; projects: number }> {
  const creds = await loadCredentials("airtable");
  if (!creds) throw new Error("Airtable is not connected.");
  const pat = patOf(creds.secrets);
  const baseId = String(creds.meta.baseId ?? "");
  const issuesTableId = String(creds.meta.issuesTableId ?? "");
  const projectsTableId = String(creds.meta.projectsTableId ?? "");
  assertIds(pat, baseId, issuesTableId, projectsTableId);
  const issues = await listIssues();
  const issueRecords = issues.map((issue) => ({
    fields: {
      "Cline ID": issue.id,
      Title: issue.title,
      State: issue.state,
      Identifier: `${issue.teamKey ?? "CLN"}-${issue.teamNumber ?? issue.number}`,
      Priority: issue.priority ?? "",
    },
  }));
  await upsertBatch(pat, baseId, issuesTableId, issueRecords);
  let projects = 0;
  if (projectsTableId) {
    const seen = new Map<string, string>();
    for (const issue of issues) {
      if (issue.projectId && issue.projectName) seen.set(issue.projectId, issue.projectName);
    }
    const projectRecords = [...seen.entries()].map(([id, name]) => ({ fields: { "Cline ID": id, Title: name } }));
    await upsertBatch(pat, baseId, projectsTableId, projectRecords);
    projects = projectRecords.length;
  }
  await recordAudit({ action: "airtable.sync", entityType: "integration", entityId: "airtable", metadata: { issues: issueRecords.length, projects } });
  return { issues: issueRecords.length, projects };
}

const pending = new Map<string, ReturnType<typeof setTimeout>>();

export function scheduleAirtableUpsert(issueId: string): void {
  const existing = pending.get(issueId);
  if (existing) clearTimeout(existing);
  pending.set(issueId, setTimeout(() => {
    pending.delete(issueId);
    void syncIssuesToAirtable().catch(async (error: unknown) => {
      const message = error instanceof Error ? error.message : "Airtable upsert failed.";
      await logDeliveryFailure("airtable", message).catch(() => undefined);
      await recordAudit({ action: "airtable.delivery_failed", entityType: "issue", entityId: issueId, metadata: { error: message } });
    });
  }, 1500));
}

export const airtableProvider: ProviderDefinition = {
  id: "airtable",
  slug: "airtable",
  label: "Airtable",
  category: "Collaboration",
  description: "Upsert Cline issues into an Airtable base. A Cline ID field is required on the table.",
  authType: "token",
  docsUrl: "https://airtable.com/developers/web/api/introduction",
  fields: [
    { key: "pat", label: "Personal access token", secret: true, required: true, placeholder: "pat…", help: "Needs schema.bases:read for the metadata test, and data.records:read/write on the base." },
    { key: "baseId", label: "Base id", secret: false, required: true, placeholder: "app…" },
    { key: "issuesTableId", label: "Issues table id", secret: false, required: true, placeholder: "tbl…" },
    { key: "projectsTableId", label: "Projects table id", secret: false, required: false, placeholder: "tbl…" },
  ],
  capabilities: ["read", "write", "sync", "webhook"],
  webhook: {
    signature: "none",
    header: "x-airtable-content-mac",
    events: ["ping", "notification"],
    userProvidedSecret: true,
    instructions: "Optional. Create a webhook with POST /v0/bases/<base>/webhooks and paste macSecretBase64 as the signing secret. Cline checks X-Airtable-Content-MAC (HMAC-SHA256, base64) on the raw body. Ping notifications are acknowledged. Payload listing stays on the next admin sync.",
  },
  async test(ctx) {
    const pat = patOf(ctx.secrets);
    const baseId = String(ctx.meta.baseId ?? ctx.secrets.baseId ?? "").trim();
    const issuesTableId = String(ctx.meta.issuesTableId ?? ctx.secrets.issuesTableId ?? "").trim();
    const projectsTableId = String(ctx.meta.projectsTableId ?? "").trim();
    try {
      assertIds(pat, baseId, issuesTableId, projectsTableId);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Invalid Airtable fields." };
    }
    const meta = await airtable(pat, `/v0/meta/bases/${baseId}/tables`);
    if (meta.ok) {
      const body = (await meta.json()) as { tables?: { id: string }[] };
      return { ok: true, message: `Base has ${body.tables?.length ?? 0} tables.` };
    }
    const fallback = await airtable(pat, `/v0/${baseId}/${encodeURIComponent(issuesTableId)}?maxRecords=1`);
    if (!fallback.ok) return { ok: false, message: `Airtable rejected the token (${meta.status}, fallback ${fallback.status}). schema.bases:read is optional.` };
    return { ok: true, message: "Read one record from the issues table." };
  },
  async handleWebhook(ctx) {
    const secret = ctx.webhookSecret || "";
    const mac = ctx.headers["x-airtable-content-mac"] || "";
    if (!verifyAirtableMac(ctx.rawBody, mac, secret)) return { handled: false, message: "Bad Airtable content MAC." };
    const payload = ctx.payload && typeof ctx.payload === "object" ? (ctx.payload as { base?: { id?: string }; timestamp?: string }) : {};
    if (!payload.base && ctx.event === "ping") return { handled: true, message: "Airtable ping." };
    await recordAudit({ action: "airtable.webhook", entityType: "integration", entityId: "airtable", metadata: { event: ctx.event } });
    return { handled: true, message: "Airtable notification accepted." };
  },
};
