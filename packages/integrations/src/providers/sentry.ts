import { createIssueComment, listExternalLinks, listMembers } from "@cline/db";
import { assertPublicHttps, createIssueFromExternal, safeFetch, verifyHmac } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

function tokenOf(secrets: Record<string, string>): string {
  return (secrets.authToken || secrets.token || "").trim();
}

function baseOf(meta: Record<string, unknown>, secrets: Record<string, string>): URL {
  const raw = String(meta.baseUrl || secrets.baseUrl || "https://sentry.io").trim() || "https://sentry.io";
  const url = new URL(raw.endsWith("/") ? raw : `${raw}/`);
  assertPublicHttps(url);
  const host = url.hostname.toLowerCase();
  if (host !== "sentry.io" && !host.endsWith(".sentry.io")) throw new Error("Sentry host is not allowed.");
  return url;
}

async function sentryFetch(base: URL, token: string, path: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(path.replace(/^\//, ""), base);
  return safeFetch(url.toString(), {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
}

export function sentryIssueIdFromUrl(url: string): { org: string; id: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  if (host !== "sentry.io" && !host.endsWith(".sentry.io")) return null;
  const parts = parsed.pathname.split("/").filter(Boolean);
  const orgIndex = parts.indexOf("issues");
  if (parts[0] === "organizations" && orgIndex > 1 && parts[orgIndex + 1]) {
    return { org: parts[1] ?? "", id: parts[orgIndex + 1] ?? "" };
  }
  return null;
}

export async function createIssueFromSentryUrl(url: string, token?: string, orgSlug?: string, baseUrl?: string): Promise<{ id: string; created: boolean }> {
  const ref = sentryIssueIdFromUrl(url);
  if (!ref) throw new Error("That is not a Sentry issue URL.");
  const { loadCredentials } = await import("./shared.js");
  const creds = token ? null : await loadCredentials("sentry");
  const resolved = token || (creds ? tokenOf(creds.secrets) : "");
  if (!resolved) throw new Error("Sentry is not connected.");
  const base = baseOf({ baseUrl: baseUrl || creds?.meta.baseUrl }, creds?.secrets ?? {});
  const org = orgSlug || String(creds?.meta.orgSlug || ref.org);
  const response = await sentryFetch(base, resolved, `api/0/organizations/${encodeURIComponent(org)}/issues/${encodeURIComponent(ref.id)}/`);
  if (!response.ok) throw new Error(`Sentry issue lookup failed (${response.status}).`);
  const body = (await response.json()) as { id?: string; title?: string; culprit?: string; permalink?: string };
  const externalId = String(body.id || ref.id);
  return createIssueFromExternal({
    provider: "sentry",
    externalId,
    externalUrl: body.permalink || url,
    title: body.title || `Sentry issue ${externalId}`,
    description: body.culprit ? `Culprit: ${body.culprit}\n${body.permalink || url}` : body.permalink || url,
    labels: ["sentry"],
    kind: "error",
  });
}

async function commentOn(issueId: string, body: string): Promise<void> {
  const members = await listMembers();
  const author = members.find((member) => member.role === "admin") ?? members[0];
  if (!author) return;
  await createIssueComment({ issueId, authorId: author.id, body });
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

export const sentryProvider: ProviderDefinition = {
  id: "sentry",
  slug: "sentry",
  label: "Sentry",
  category: "Bug Reporting",
  description: "Create Cline issues from Sentry alerts and resolve the Sentry issue when the Cline issue is completed.",
  authType: "token",
  docsUrl: "https://docs.sentry.io/api/",
  fields: [
    { key: "authToken", label: "Auth token", secret: true, required: true, placeholder: "sntrys_…" },
    { key: "orgSlug", label: "Organization slug", secret: false, required: true },
    { key: "projectSlug", label: "Project slug", secret: false, required: false },
    { key: "baseUrl", label: "Base URL", secret: false, required: false, placeholder: "https://sentry.io", kind: "url" },
  ],
  capabilities: ["read", "write", "webhook"],
  webhook: {
    signature: "hmac-sha256",
    header: "sentry-hook-signature",
    events: ["issue", "event_alert", "metric_alert"],
    instructions: "Use the Sentry integration Client Secret as the webhook secret. Sentry signs the raw body with HMAC-SHA256 hex in sentry-hook-signature.",
  },
  async test(ctx) {
    const token = tokenOf(ctx.secrets);
    const org = String(ctx.meta.orgSlug || ctx.secrets.orgSlug || "").trim();
    if (!token || !org) return { ok: false, message: "Auth token and organization slug are required." };
    const base = baseOf(ctx.meta, ctx.secrets);
    const response = await sentryFetch(base, token, `api/0/organizations/${encodeURIComponent(org)}/`);
    if (!response.ok) return { ok: false, message: `Sentry rejected the token (${response.status}).` };
    const body = (await response.json()) as { slug?: string; name?: string };
    return { ok: true, message: `Connected to ${body.name || body.slug || org}.` };
  },
  async handleWebhook(ctx) {
    const secret = ctx.webhookSecret || ctx.secrets.webhookSecret || "";
    const signature = ctx.headers["sentry-hook-signature"] || ctx.headers["Sentry-Hook-Signature"] || "";
    if (secret && !verifyHmac(ctx.rawBody, signature, secret, "sha256")) return { handled: false, message: "Bad Sentry signature." };
    const resource = (ctx.headers["sentry-hook-resource"] || "").toLowerCase();
    const payload = asRecord(ctx.payload);
    const data = asRecord(payload.data);
    const issue = asRecord(data.issue);
    const event = String(payload.action || ctx.event || resource);
    if (resource === "issue" && event !== "created" && ctx.event !== "issue") return { handled: true, message: "Ignored Sentry issue action." };
    const id = String(issue.id || data.issue_id || "");
    if (!id) return { handled: false, message: "No Sentry issue id." };
    const title = String(issue.title || data.title || `Sentry ${resource || "alert"} ${id}`);
    const culprit = String(issue.culprit || data.culprit || "");
    const permalink = String(issue.permalink || issue.web_url || data.web_url || "");
    const created = await createIssueFromExternal({
      provider: "sentry",
      externalId: id,
      externalUrl: permalink || null,
      title,
      description: [culprit, permalink].filter(Boolean).join("\n"),
      labels: ["sentry"],
      kind: "error",
    });
    return { handled: true, issueIds: [created.id], message: created.created ? "Created issue." : "Already linked." };
  },
  async onIssueEvent(ctx) {
    const links = await listExternalLinks(ctx.issueId);
    const sentryLinks = links.filter((link) => link.repoFullName === "ext/sentry");
    if (!sentryLinks.length) return;
    const token = tokenOf(ctx.secrets);
    if (!token) return;
    const base = baseOf(ctx.meta, ctx.secrets);
    for (const link of sentryLinks) {
      const response = await sentryFetch(base, token, `api/0/issues/${encodeURIComponent(link.externalId)}/`, {
        method: "PUT",
        body: JSON.stringify({ status: "resolved" }),
      });
      if (!response.ok) continue;
      await commentOn(ctx.issueId, `Resolved Sentry issue ${link.externalId}.`);
    }
  },
};
