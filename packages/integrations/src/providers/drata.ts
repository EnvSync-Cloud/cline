import { createIssueComment, findIssueByExternalKey, listMembers, transitionIssue } from "@cline/db";
import { recordAudit } from "../fanout.js";
import { createIssueFromExternal, loadCredentials, safeFetch, verifyHmac } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

const REGIONS: Record<string, string> = {
  us: "https://public-api.drata.com",
  eu: "https://public-api.eu.drata.com",
  apac: "https://public-api.apac.drata.com",
};

function baseOf(meta: Record<string, unknown>): string {
  const region = String(meta.region || "us").toLowerCase();
  const base = REGIONS[region];
  if (!base) throw new Error("Region must be us, eu, or apac.");
  return base;
}

async function drataGet(base: string, apiKey: string, path: string): Promise<Response> {
  return safeFetch(`${base}${path}`, { headers: { Authorization: `Bearer ${apiKey}` } });
}

type Finding = { id?: string | number; name?: string; status?: string; checkResult?: string };

function failing(row: Finding): boolean {
  const status = `${row.status || ""} ${row.checkResult || ""}`.toUpperCase();
  return status.includes("FAIL") || status.includes("NOT_PASSING") || status.includes("NEEDS");
}

async function pull(base: string, apiKey: string): Promise<Finding[]> {
  const monitors = await drataGet(base, apiKey, "/public/monitors?limit=100");
  if (monitors.ok) {
    const body = (await monitors.json()) as { data?: Finding[]; results?: Finding[] };
    return body.data ?? body.results ?? [];
  }
  const controls = await drataGet(base, apiKey, "/public/controls?limit=100");
  if (!controls.ok) throw new Error(`Drata findings failed (${monitors.status}/${controls.status}).`);
  const body = (await controls.json()) as { data?: Finding[]; results?: Finding[] };
  return body.data ?? body.results ?? [];
}

async function comment(issueId: string, body: string): Promise<void> {
  const members = await listMembers();
  const author = members.find((member) => member.role === "admin") ?? members[0];
  if (!author) return;
  await createIssueComment({ issueId, authorId: author.id, body });
}

async function ingest(row: Finding): Promise<string | null> {
  const id = String(row.id ?? "");
  if (!id) return null;
  const title = row.name || `Drata finding ${id}`;
  if (!failing(row)) {
    const existing = await findIssueByExternalKey(`drata:${id}`);
    if (!existing) return null;
    if (existing.state !== "Done") {
      await transitionIssue({ id: existing.id, state: "Done", enforce: true });
      await comment(existing.id, "Drata monitor is passing.");
    }
    return existing.id;
  }
  const created = await createIssueFromExternal({
    provider: "drata",
    externalId: id,
    externalUrl: null,
    title,
    description: `Drata status: ${row.status || row.checkResult || "failing"}`,
    labels: ["compliance"],
  });
  return created.id;
}

export async function syncDrataFindings(): Promise<{ failing: number }> {
  const creds = await loadCredentials("drata");
  if (!creds) throw new Error("Drata is not connected.");
  const apiKey = (creds.secrets.apiKey || "").trim();
  if (!apiKey) throw new Error("Drata API key is required.");
  const rows = await pull(baseOf(creds.meta), apiKey);
  let failingCount = 0;
  for (const row of rows) {
    const id = await ingest(row);
    if (id && failing(row)) failingCount += 1;
  }
  await recordAudit({ action: "drata.sync", entityType: "integration", entityId: "drata", metadata: { failing: failingCount, scanned: rows.length } });
  return { failing: failingCount };
}

export const drataProvider: ProviderDefinition = {
  id: "drata",
  slug: "drata",
  label: "Drata",
  category: "Security & Compliance",
  description: "Pull failing Drata monitors into Cline issues and close them when they pass.",
  authType: "api_key",
  docsUrl: "https://developers.drata.com",
  fields: [
    { key: "apiKey", label: "API key", secret: true, required: true },
    { key: "region", label: "Region", secret: false, required: true, kind: "select", options: [{ value: "us", label: "United States" }, { value: "eu", label: "Europe" }, { value: "apac", label: "Asia Pacific" }] },
  ],
  capabilities: ["read", "sync", "webhook"],
  webhook: {
    signature: "hmac-sha256",
    header: "signature",
    events: ["monitor.updated", "control.updated"],
    instructions: "Drata signs the raw body with HMAC-SHA256. Send the hex digest in the Signature header as sha256=<hex>. Cline then re-syncs findings.",
  },
  async test(ctx) {
    const apiKey = (ctx.secrets.apiKey || "").trim();
    if (!apiKey) return { ok: false, message: "API key is required." };
    let base: string;
    try {
      base = baseOf(ctx.meta);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Bad region." };
    }
    const controls = await drataGet(base, apiKey, "/public/controls?limit=1");
    if (controls.ok) return { ok: true, message: "Drata controls endpoint accepted." };
    const spaces = await drataGet(base, apiKey, "/public/workspaces");
    if (!spaces.ok) return { ok: false, message: `Drata rejected the key (${controls.status}, workspaces ${spaces.status}).` };
    return { ok: true, message: "Drata workspaces endpoint accepted." };
  },
  async handleWebhook(ctx) {
    const secret = ctx.webhookSecret || "";
    const signature = ctx.headers.signature || ctx.headers["x-drata-signature"] || "";
    if (secret && !verifyHmac(ctx.rawBody, signature, secret, "sha256", "sha256=")) return { handled: false, message: "Bad Drata signature." };
    await syncDrataFindings();
    await recordAudit({ action: "drata.webhook", entityType: "integration", entityId: "drata", metadata: { event: ctx.event } });
    return { handled: true, message: "Drata re-sync started." };
  },
};
