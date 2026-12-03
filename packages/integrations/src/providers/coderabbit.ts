import type { ExternalLinkKind } from "@cline/config";
import { createIssueComment, listMembers } from "@cline/db";
import { assertPublicHttps, createIssueFromExternal, safeFetch, verifyHmac } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

const DEFAULT_BASE = "https://api.coderabbit.ai";
const HOSTS = new Set(["api.coderabbit.ai", "api.eu.coderabbit.ai"]);

function text(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function header(headers: Record<string, string>, name: string): string {
  const found = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  return found?.[1] ?? "";
}

function httpsUrl(...values: unknown[]): string {
  for (const value of values) {
    const raw = text(value);
    if (!raw.startsWith("https://")) continue;
    try {
      const url = new URL(raw);
      if (url.protocol === "https:") return url.toString();
    } catch {
      continue;
    }
  }
  return "";
}

function coderabbitBase(meta: Record<string, unknown>, secrets: Record<string, string>): URL {
  const raw = text(meta.baseUrl || secrets.baseUrl) || DEFAULT_BASE;
  const url = new URL(raw.endsWith("/") ? raw : `${raw}/`);
  assertPublicHttps(url);
  if (!HOSTS.has(url.hostname.toLowerCase())) throw new Error("CodeRabbit host is not allowed.");
  return url;
}

function eventName(payload: Record<string, unknown>, headers: Record<string, string>, fallback: string): string {
  const data = asRecord(payload.data);
  return text(payload.event || payload.type || payload.action || data.event || data.type || data.action || header(headers, "x-event-type") || fallback);
}

function isHandshake(event: string, payload: Record<string, unknown>): boolean {
  const name = event.toLowerCase();
  if (name === "ping" || name === "test" || name === "handshake" || name === "url_verification" || name === "challenge") return true;
  if (name.endsWith(".ping") || name.endsWith(".test") || name.includes("handshake")) return true;
  const review = payload.review ?? asRecord(payload.data).review;
  const pull = payload.pull_request ?? payload.pullRequest;
  const finding = payload.finding ?? asRecord(payload.data).finding;
  return typeof payload.challenge === "string" && !review && !pull && !finding;
}

function isCommentLike(event: string): boolean {
  const name = event.toLowerCase();
  return name.includes("finding") || name.includes("comment") || name.includes("note") || name.includes("summary") || name.includes("thread");
}

function isReviewEvent(event: string): boolean {
  if (!event) return true;
  return /review|finding|summary|comment|note|thread|pull_request|pullrequest|completed|failed|created|updated/.test(event.toLowerCase());
}

type ReviewParts = {
  externalId: string;
  title: string;
  summary: string;
  url: string;
  kind: ExternalLinkKind;
};

function reviewParts(payload: Record<string, unknown>, event: string): ReviewParts {
  const data = asRecord(payload.data);
  const review = asRecord(payload.review ?? data.review ?? payload.pull_request_review);
  const pull = asRecord(payload.pull_request ?? payload.pullRequest ?? data.pull_request ?? data.pullRequest ?? review.pull_request ?? review.pullRequest);
  const finding = asRecord(payload.finding ?? data.finding ?? payload.comment ?? data.comment ?? review.finding);
  const repository = asRecord(payload.repository ?? data.repository ?? pull.repository ?? asRecord(pull.base).repo);
  const reviewId = text(review.id ?? review.review_id ?? payload.review_id ?? data.review_id ?? finding.review_id);
  const prNumber = text(pull.number ?? pull.pull_request_number ?? payload.pull_request_number ?? data.pull_request_number);
  const prUrl = httpsUrl(pull.html_url, pull.url, pull.web_url, payload.pull_request_url, data.pull_request_url);
  const repo = text(repository.full_name ?? repository.name ?? pull.repo);
  const findingId = text(finding.id ?? finding.finding_id ?? payload.finding_id ?? data.finding_id);
  let externalId = "";
  if (reviewId) externalId = reviewId;
  else if (prUrl && prNumber) externalId = `${prUrl}#${prNumber}`;
  else if (repo && prNumber) externalId = `${repo}#${prNumber}`;
  else if (prUrl) externalId = prUrl;
  else if (findingId) externalId = findingId;
  else if (isReviewEvent(event)) externalId = text(payload.id ?? data.id);
  const url = httpsUrl(review.html_url, review.url, finding.html_url, finding.url, prUrl, payload.url, data.url);
  const summary = text(review.summary ?? review.body ?? payload.summary ?? data.summary ?? finding.summary ?? finding.body ?? finding.message ?? payload.message ?? data.message ?? pull.body);
  const reason = text(review.reason ?? payload.reason ?? data.reason ?? finding.reason);
  const title = text(review.title ?? pull.title ?? finding.title ?? payload.title ?? data.title) || (prNumber ? `CodeRabbit review on PR #${prNumber}` : "CodeRabbit review");
  const body = [summary, reason && `Reason: ${reason}`, repo && `Repository: ${repo}`, url].filter(Boolean).join("\n");
  return { externalId, title: title.slice(0, 240), summary: body, url, kind: prNumber || prUrl ? "pr" : "issue" };
}

function principalLabel(body: Record<string, unknown>): { who: string; org: string } {
  const principal = asRecord(body.principal);
  const owner = asRecord(principal.owner);
  const scope = asRecord(body.scope);
  const organization = asRecord(body.organization ?? body.org);
  const user = asRecord(body.user);
  const who = text(owner.name ?? owner.login ?? owner.username ?? user.name ?? user.login ?? principal.name ?? principal.login ?? principal.id ?? owner.provider_user_id);
  const org = text(organization.name ?? organization.slug ?? scope.organization_name ?? scope.name ?? scope.org_name ?? body.organization_name);
  return { who, org };
}

async function commentOn(issueId: string, body: string): Promise<void> {
  const members = await listMembers();
  const author = members.find((member) => member.role === "admin") ?? members[0];
  if (!author) return;
  await createIssueComment({ issueId, authorId: author.id, body });
}

export const coderabbitProvider: ProviderDefinition = {
  id: "coderabbit",
  slug: "coderabbit",
  label: "CodeRabbit",
  category: "AI & Agents",
  description: "Turn CodeRabbit pull request reviews, summaries, and findings into Cline issues.",
  authType: "api_key",
  docsUrl: "https://docs.coderabbit.ai/api",
  fields: [
    { key: "apiKey", label: "API key", secret: true, required: true, placeholder: "cr-…", help: "Create a user or agentic key in CodeRabbit API keys settings. Sent as x-coderabbitai-api-key." },
    { key: "orgSlug", label: "Organization slug", secret: false, required: false },
    { key: "webhookSigningSecret", label: "Webhook signing secret", secret: true, required: false, help: "Optional HMAC secret for inbound review webhooks. Cline verifies x-coderabbit-signature as sha256=<hex> of the raw body. Leave blank and Cline generates one." },
    { key: "baseUrl", label: "API base URL", secret: false, required: false, kind: "url", placeholder: DEFAULT_BASE, help: "Defaults to https://api.coderabbit.ai. EU organizations use https://api.eu.coderabbit.ai." },
  ],
  capabilities: ["read", "webhook"],
  webhook: {
    signature: "hmac-sha256",
    header: "x-coderabbit-signature",
    events: ["review.completed", "review.failed", "review.summary", "finding.created"],
    userProvidedSecret: false,
    instructions: "Point CodeRabbit, or a relay, at /api/webhooks/coderabbit (the URL below). Sign the raw body with HMAC-SHA256 and send the digest in x-coderabbit-signature as sha256=<hex>. Review completed, failed, summary, and finding events open or update a Cline issue.",
  },
  async test(ctx) {
    const key = text(ctx.secrets.apiKey);
    if (!key) return { ok: false, message: "API key is required." };
    try {
      const base = coderabbitBase(ctx.meta, ctx.secrets);
      const response = await safeFetch(new URL("v1/me", base).toString(), {
        headers: { Accept: "application/json", "x-coderabbitai-api-key": key },
      });
      if (!response.ok) return { ok: false, message: `CodeRabbit rejected the key (${response.status}).` };
      let body: Record<string, unknown> = {};
      try {
        body = asRecord(await response.json());
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : "CodeRabbit response was not JSON." };
      }
      const { who, org } = principalLabel(body);
      const subject = [org, who].filter(Boolean).join(" / ");
      let message = subject ? `Connected to CodeRabbit as ${subject}.` : "Connected to CodeRabbit.";
      const orgSlug = text(ctx.meta.orgSlug || ctx.secrets.orgSlug);
      if (orgSlug) {
        try {
          const probe = new URL("v1/me", base);
          probe.searchParams.set("org_name", orgSlug);
          const scoped = await safeFetch(probe.toString(), { headers: { Accept: "application/json", "x-coderabbitai-api-key": key } });
          if (scoped.ok) message = `${message.slice(0, -1)} (organization ${orgSlug}).`;
        } catch {
          // /v1/me already succeeded. An org-scoped probe is optional.
        }
      }
      return { ok: true, message };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "CodeRabbit request failed." };
    }
  },
  async handleWebhook(ctx) {
    try {
      const secret = text(ctx.secrets.webhookSigningSecret || ctx.webhookSecret);
      if (secret) {
        const signature = header(ctx.headers, "x-coderabbit-signature");
        if (!verifyHmac(ctx.rawBody, signature, secret, "sha256", "sha256=")) return { handled: false, message: "Bad CodeRabbit signature." };
      }
      const payload = asRecord(ctx.payload);
      const event = eventName(payload, ctx.headers, ctx.event);
      if (isHandshake(event, payload)) return { handled: true, message: "Ignored CodeRabbit handshake." };
      const parts = reviewParts(payload, event);
      if (!parts.externalId) {
        if (event && !isReviewEvent(event)) return { handled: true, message: `Ignored CodeRabbit event ${event}.` };
        return { handled: false, message: "No CodeRabbit review id." };
      }
      const created = await createIssueFromExternal({
        provider: "coderabbit",
        externalId: parts.externalId,
        externalUrl: parts.url || null,
        title: parts.title,
        description: parts.summary,
        labels: ["coderabbit"],
        kind: parts.kind,
      });
      if (!created.created && isCommentLike(event)) {
        const note = [`CodeRabbit ${event}`, parts.title, parts.summary].filter(Boolean).join("\n");
        await commentOn(created.id, note);
        return { handled: true, issueIds: [created.id], message: "Already linked. Added a comment." };
      }
      return { handled: true, issueIds: [created.id], message: created.created ? "Created issue." : "Already linked." };
    } catch (error) {
      return { handled: false, message: error instanceof Error ? error.message : "CodeRabbit webhook failed." };
    }
  },
};
