import { createIssueComment, findIssueByExternalKey, listMembers, transitionIssue } from "@cline/db";
import { recordAudit } from "../fanout.js";
import { createIssueFromExternal, loadCredentials, safeFetch } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

const API = "https://api.vanta.com";

type Token = { access: string; expiresAt: number };
let cached: Token | null = null;

async function accessToken(clientId: string, clientSecret: string): Promise<string> {
  if (cached && cached.expiresAt > Date.now() + 15_000) return cached.access;
  const response = await safeFetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, scope: "vanta-api.all:read", grant_type: "client_credentials" }),
  });
  if (!response.ok) throw new Error(`Vanta token request failed (${response.status}).`);
  const body = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new Error("Vanta did not return an access token.");
  cached = { access: body.access_token, expiresAt: Date.now() + Math.max(30, (body.expires_in ?? 3600) - 30) * 1000 };
  return body.access_token;
}

async function vantaGet(token: string, path: string): Promise<Response> {
  return safeFetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
}

type VantaTest = { id?: string; name?: string; status?: string; displayName?: string };

async function listTests(token: string, statusFilter: string): Promise<VantaTest[]> {
  const out: VantaTest[] = [];
  let cursor = "";
  for (let page = 0; page < 20; page += 1) {
    const query = new URLSearchParams({ pageSize: "100", statusFilter });
    if (cursor) query.set("pageCursor", cursor);
    const response = await vantaGet(token, `/v1/tests?${query.toString()}`);
    if (!response.ok) throw new Error(`Vanta tests failed (${response.status}).`);
    const body = (await response.json()) as { results?: VantaTest[]; pageInfo?: { endCursor?: string; hasNextPage?: boolean } };
    out.push(...(body.results ?? []));
    if (!body.pageInfo?.hasNextPage || !body.pageInfo.endCursor) break;
    cursor = body.pageInfo.endCursor;
  }
  return out;
}

async function comment(issueId: string, body: string): Promise<void> {
  const members = await listMembers();
  const author = members.find((member) => member.role === "admin") ?? members[0];
  if (!author) return;
  await createIssueComment({ issueId, authorId: author.id, body });
}

async function ingest(test: VantaTest, failing: boolean): Promise<string | null> {
  const id = String(test.id || "");
  if (!id) return null;
  const title = test.displayName || test.name || `Vanta test ${id}`;
  const url = `https://app.vanta.com/tests/${encodeURIComponent(id)}`;
  if (!failing) {
    const existing = await findIssueByExternalKey(`vanta:${id}`);
    if (!existing) return null;
    if (existing.state !== "Done") {
      await transitionIssue({ id: existing.id, state: "Done", enforce: true });
      await comment(existing.id, "Vanta test is passing again.");
    }
    return existing.id;
  }
  const created = await createIssueFromExternal({
    provider: "vanta",
    externalId: id,
    externalUrl: url,
    title,
    description: url,
    labels: ["compliance"],
    kind: "issue",
  });
  return created.id;
}

export async function syncVantaFindings(): Promise<{ failing: number; closed: number }> {
  const creds = await loadCredentials("vanta");
  if (!creds) throw new Error("Vanta is not connected.");
  const clientId = String(creds.meta.clientId ?? "");
  const clientSecret = creds.secrets.clientSecret || "";
  if (!clientId || !clientSecret) throw new Error("Vanta client id and secret are required.");
  const token = await accessToken(clientId, clientSecret);
  const failing = await listTests(token, "NEEDS_ATTENTION");
  const ids: string[] = [];
  for (const test of failing) {
    const id = await ingest(test, true);
    if (id) ids.push(id);
  }
  const passing = await listTests(token, "OK");
  let closed = 0;
  for (const test of passing) {
    const id = await ingest(test, false);
    if (id) closed += 1;
  }
  await recordAudit({ action: "vanta.sync", entityType: "integration", entityId: "vanta", metadata: { failing: ids.length, closed } });
  return { failing: ids.length, closed };
}

export const vantaProvider: ProviderDefinition = {
  id: "vanta",
  slug: "vanta",
  label: "Vanta",
  category: "Security & Compliance",
  description: "Pull failing Vanta tests into Cline issues and close them when the test passes.",
  authType: "client_credentials",
  docsUrl: "https://developer.vanta.com/docs",
  fields: [
    { key: "clientId", label: "Client id", secret: false, required: true },
    { key: "clientSecret", label: "Client secret", secret: true, required: true },
  ],
  capabilities: ["read", "sync", "webhook"],
  webhook: {
    signature: "token",
    header: "x-vanta-token",
    events: ["test.status_changed"],
    instructions: "Send Vanta test-status events to the webhook URL with header x-vanta-token set to the shared secret Cline shows after connect. The access token from client credentials is cached in memory only.",
  },
  async test(ctx) {
    const clientId = String(ctx.meta.clientId ?? ctx.secrets.clientId ?? "").trim();
    const clientSecret = (ctx.secrets.clientSecret || "").trim();
    if (!clientId || !clientSecret) return { ok: false, message: "Client id and client secret are required." };
    try {
      const token = await accessToken(clientId, clientSecret);
      const response = await vantaGet(token, "/v1/tests?pageSize=1");
      if (!response.ok) return { ok: false, message: `Vanta tests request failed (${response.status}).` };
      return { ok: true, message: "Vanta token and tests endpoint accepted." };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Vanta test failed." };
    }
  },
  async handleWebhook(ctx) {
    const payload = ctx.payload && typeof ctx.payload === "object" ? (ctx.payload as { test?: VantaTest; id?: string; status?: string }) : {};
    const test = payload.test ?? { id: payload.id, status: payload.status };
    const status = String(test.status || "").toUpperCase();
    const id = await ingest(test, status === "NEEDS_ATTENTION" || status === "FAIL" || status === "FAILED");
    await recordAudit({ action: "vanta.webhook", entityType: "integration", entityId: "vanta", metadata: { testId: test.id ?? null } });
    return { handled: true, issueIds: id ? [id] : [], message: "Vanta test ingested." };
  },
};
