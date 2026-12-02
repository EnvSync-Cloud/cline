import { createIssueComment, findIssueByExternalKey, listMembers } from "@cline/db";
import { assertPublicHttps, createIssueFromExternal, safeFetch, verifyHmac } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

const DEFAULT_BASE = "https://api.us-west-2.aws.dash0.com";

function tokenOf(secrets: Record<string, string>): string {
  return (secrets.authToken || secrets.token || "").trim();
}

function baseOf(meta: Record<string, unknown>, secrets: Record<string, string>): URL {
  const raw = String(meta.apiBaseUrl || secrets.apiBaseUrl || DEFAULT_BASE).trim() || DEFAULT_BASE;
  const url = new URL(raw.endsWith("/") ? raw : `${raw}/`);
  assertPublicHttps(url);
  const host = url.hostname.toLowerCase();
  if (!host.endsWith(".dash0.com") && host !== "dash0.com") throw new Error("Dash0 host is not allowed.");
  return url;
}

function datasetOf(meta: Record<string, unknown>, secrets: Record<string, string>): string {
  return String(meta.dataset || secrets.dataset || "default").trim() || "default";
}

async function dash0Fetch(base: URL, token: string, path: string, dataset: string): Promise<Response> {
  const url = new URL(path.replace(/^\//, ""), base);
  if (dataset) url.searchParams.set("dataset", dataset);
  return safeFetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function header(headers: Record<string, string>, name: string): string {
  const found = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  return found?.[1] ?? "";
}

export const dash0Provider: ProviderDefinition = {
  id: "dash0",
  slug: "dash0",
  label: "Dash0",
  category: "Observability",
  description: "Turn Dash0 check-rule alerts into Cline issues. A resolve notification comments on the linked issue.",
  authType: "token",
  docsUrl: "https://www.dash0.com/documentation/dash0/api",
  fields: [
    { key: "authToken", label: "Auth token", secret: true, required: true, placeholder: "auth_…", help: "Dash0 API token sent as Authorization: Bearer." },
    { key: "apiBaseUrl", label: "API base URL", secret: false, required: false, placeholder: DEFAULT_BASE, kind: "url" },
    { key: "dataset", label: "Dataset", secret: false, required: false, placeholder: "default" },
  ],
  capabilities: ["read", "webhook"],
  webhook: {
    signature: "hmac-sha256",
    header: "x-dash0-signature",
    events: ["check_rule", "failed", "degraded", "resolved"],
    instructions:
      "Dash0 notification channel Webhook. When Dash0 sends x-dash0-signature it must be HMAC-SHA256 hex of the raw body using the webhook secret. Otherwise send the same secret as Authorization: Bearer, x-dash0-token, or ?token=.",
  },
  async test(ctx) {
    const token = tokenOf(ctx.secrets);
    if (!token) return { ok: false, message: "Auth token is required." };
    const base = baseOf(ctx.meta, ctx.secrets);
    const response = await dash0Fetch(base, token, "api/alerting/check-rules", datasetOf(ctx.meta, ctx.secrets));
    if (!response.ok) return { ok: false, message: `Dash0 rejected the token (${response.status}).` };
    return { ok: true, message: "Dash0 check rules are reachable." };
  },
  async handleWebhook(ctx) {
    const secret = ctx.webhookSecret || "";
    const signature = header(ctx.headers, "x-dash0-signature");
    if (signature) {
      if (!verifyHmac(ctx.rawBody, signature, secret, "sha256")) return { handled: false, message: "Bad Dash0 signature." };
    } else if (secret) {
      const urlToken = new URL(`https://local.invalid/?${ctx.headers["x-query"] || ""}`).searchParams.get("token");
      const presented = header(ctx.headers, "x-dash0-token") || header(ctx.headers, "authorization").replace(/^Bearer\s+/i, "") || urlToken || "";
      if (presented !== secret) return { handled: false, message: "Dash0 webhook token did not match." };
    }
    const payload = asRecord(ctx.payload);
    const data = asRecord(payload.data);
    const check = asRecord(payload.check_rule || payload.checkRule || data.check_rule);
    const status = String(payload.status || payload.state || data.status || ctx.event || "").toLowerCase();
    const id = String(check.id || payload.checkRuleId || payload.id || data.id || "");
    if (!id) return { handled: false, message: "No Dash0 check id." };
    if (status.includes("resolv") || status === "ok" || status === "healthy") {
      const existing = await findIssueByExternalKey(`dash0:${id}`);
      if (!existing) return { handled: true, message: "No open Dash0 issue to resolve." };
      const members = await listMembers();
      const author = members.find((member) => member.role === "admin") ?? members[0];
      if (author) await createIssueComment({ issueId: existing.id, authorId: author.id, body: `Dash0 check ${id} resolved.` });
      return { handled: true, issueIds: [existing.id], message: "Commented on resolve." };
    }
    const interesting = status.includes("fail") || status.includes("degrad") || status.includes("fir") || status.includes("alert") || ctx.event === "check_rule" || !status;
    if (!interesting) return { handled: true, message: "Ignored Dash0 status." };
    const name = String(check.name || payload.name || data.title || `Dash0 check ${id}`);
    const created = await createIssueFromExternal({
      provider: "dash0",
      externalId: id,
      externalUrl: typeof payload.url === "string" ? payload.url : null,
      title: name,
      description: `Dash0 ${status || "alert"} for check ${id}.`,
      labels: ["dash0"],
      kind: "alert",
    });
    return { handled: true, issueIds: [created.id] };
  },
};
