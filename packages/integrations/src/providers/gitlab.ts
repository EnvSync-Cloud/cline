import { timingSafeEqual } from "node:crypto";
import { extractIssueKeys } from "@cline/helpers";
import { applyExternalStateTransition, getIssueByKey, getWorkspaceSettings, listTeams, recordInboxEvent } from "@cline/db";
import { recordAudit } from "../fanout.js";
import { assertPublicHttps, linkExternal, safeFetch } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

function tokenOf(secrets: Record<string, string>): string {
  return (secrets.token || secrets.accessToken || secrets.apiKey || "").trim();
}

function baseOf(meta: Record<string, unknown>, secrets: Record<string, string>): URL {
  const raw = String(meta.baseUrl || secrets.baseUrl || "https://gitlab.com").trim() || "https://gitlab.com";
  const url = new URL(raw.endsWith("/") ? raw : `${raw}/`);
  assertPublicHttps(url);
  return url;
}

function headers(token: string, oauth: boolean): HeadersInit {
  return oauth ? { Authorization: `Bearer ${token}` } : { "PRIVATE-TOKEN": token };
}

function tokensEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function gitlab(base: URL, token: string, oauth: boolean, path: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(path.replace(/^\//, ""), base);
  return safeFetch(url.toString(), { ...init, headers: { ...headers(token, oauth), ...(init.headers ?? {}) } });
}

export async function registerGitlabWebhook(projectPath: string, hookUrl: string, secret: string, token?: string): Promise<{ id: number }> {
  const { loadCredentials } = await import("./shared.js");
  const creds = token ? null : await loadCredentials("gitlab");
  const resolved = token ?? (creds ? tokenOf(creds.secrets) : "");
  if (!resolved) throw new Error("GitLab is not connected.");
  const meta = creds?.meta ?? {};
  const base = baseOf(meta, creds?.secrets ?? {});
  const oauth = Boolean(creds?.secrets.accessToken) && !creds?.secrets.token && !token;
  const id = encodeURIComponent(projectPath);
  const response = await gitlab(base, resolved, oauth, `api/v4/projects/${id}/hooks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: hookUrl,
      token: secret,
      merge_requests_events: true,
      push_events: true,
      enable_ssl_verification: true,
    }),
  });
  if (!response.ok) throw new Error(`GitLab hook failed (${response.status}).`);
  const body = (await response.json()) as { id: number };
  await recordAudit({ action: "gitlab.webhook_registered", entityType: "integration", entityId: "gitlab", metadata: { projectPath, hookId: body.id } });
  return { id: body.id };
}

async function linkedIssues(texts: string[]): Promise<{ id: string; state: string }[]> {
  const teams = await listTeams();
  const keys = extractIssueKeys(texts.join("\n"), teams.map((team) => team.key));
  const issues: { id: string; state: string }[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    const issue = await getIssueByKey(key.raw);
    if (!issue || seen.has(issue.id)) continue;
    seen.add(issue.id);
    issues.push({ id: issue.id, state: issue.state });
  }
  return issues;
}

export const gitlabProvider: ProviderDefinition = {
  id: "gitlab",
  slug: "gitlab",
  label: "GitLab",
  category: "Engineering",
  description: "Link merge requests and pushes to issues.",
  authType: "token",
  docsUrl: "https://docs.gitlab.com/ee/api/rest/",
  fields: [
    { key: "baseUrl", label: "GitLab URL", secret: false, required: false, kind: "url", placeholder: "https://gitlab.com" },
    { key: "token", label: "Personal access token", secret: true, required: true, placeholder: "glpat-…" },
    { key: "projectPath", label: "Project path", secret: false, required: false, placeholder: "group/project", help: "Used when registering a webhook." },
  ],
  capabilities: ["read", "webhook", "sync"],
  webhook: {
    signature: "token",
    header: "x-gitlab-token",
    events: ["Merge Request Hook", "Push Hook"],
    instructions: "Set the GitLab webhook secret token to this integration's webhook secret. Enable Merge request and Push events.",
  },
  async test(ctx) {
    const token = tokenOf(ctx.secrets);
    if (!token) return { ok: false, message: "Add a GitLab token." };
    let base: URL;
    try {
      base = baseOf(ctx.meta, ctx.secrets);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Invalid GitLab URL." };
    }
    const oauth = Boolean(ctx.secrets.accessToken) && !ctx.secrets.token;
    const response = await gitlab(base, token, oauth, "api/v4/user");
    if (!response.ok) return { ok: false, message: `GitLab rejected the token (${response.status}).` };
    const body = (await response.json()) as { username?: string };
    return { ok: true, message: body.username ? `Connected as ${body.username}.` : "GitLab token works." };
  },
  async handleWebhook(ctx) {
    const header = ctx.headers["x-gitlab-token"] || ctx.headers["X-Gitlab-Token"] || "";
    const secret = ctx.webhookSecret || ctx.secrets.webhookSecret || "";
    if (!header || !secret || !tokensEqual(header, secret)) return { handled: false, message: "Token mismatch." };
    const event = ctx.headers["x-gitlab-event"] || ctx.event;
    const body = (ctx.payload ?? {}) as {
      object_kind?: string;
      ref?: string;
      project?: { path_with_namespace?: string; web_url?: string };
      commits?: { message?: string; title?: string }[];
      object_attributes?: { action?: string; state?: string; iid?: number; title?: string; url?: string; source_branch?: string; description?: string };
    };
    const kind = body.object_kind ?? "";
    const attrs = body.object_attributes;
    const texts: string[] = [];
    if (event === "Merge Request Hook" || kind === "merge_request") {
      texts.push(attrs?.title ?? "", attrs?.description ?? "", attrs?.source_branch ?? "");
    } else if (event === "Push Hook" || kind === "push") {
      const branch = body.ref?.startsWith("refs/heads/") ? body.ref.slice("refs/heads/".length) : body.ref ?? "";
      texts.push(branch);
      for (const commit of body.commits ?? []) texts.push(commit.message ?? "", commit.title ?? "");
    } else {
      return { handled: false, message: "Ignored event." };
    }
    const settings = await getWorkspaceSettings();
    const issues = await linkedIssues(texts);
    const issueIds: string[] = [];
    let target: "In Progress" | "Done" | null = null;
    if (event === "Merge Request Hook" || kind === "merge_request") {
      if (attrs?.action === "merge" || attrs?.state === "merged") target = "Done";
      else if (attrs?.action === "open" || attrs?.action === "reopen") target = "In Progress";
    } else if (event === "Push Hook" || kind === "push") {
      target = "In Progress";
    }
    for (const issue of issues) {
      if (target && issue.state !== target) {
        const changed = await applyExternalStateTransition(issue.id, target);
        if (changed) issueIds.push(issue.id);
      }
      if (settings.branchAutoLink && attrs?.iid && (event === "Merge Request Hook" || kind === "merge_request")) {
        await linkExternal(issue.id, {
          provider: "gitlab",
          externalId: String(attrs.iid),
          url: attrs.url ?? null,
          title: attrs.title || `MR !${attrs.iid}`,
          kind: "pr",
        });
        issueIds.push(issue.id);
      }
    }
    await recordInboxEvent({ source: "gitlab", eventType: event || kind || "webhook", payload: { kind, project: body.project?.path_with_namespace ?? null } });
    await recordAudit({ action: "gitlab.webhook", entityType: "integration", entityId: "gitlab", metadata: { event, linked: issueIds.length } });
    return { handled: true, issueIds: [...new Set(issueIds)] };
  },
};
