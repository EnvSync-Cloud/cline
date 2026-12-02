import { createHmac, timingSafeEqual } from "node:crypto";
import { findIssueByExternalKey, getIssueById, listExternalLinks } from "@cline/db";
import { recordAudit } from "../fanout.js";
import { createIssueFromExternal, recordInboxSafe } from "./issue-notes.js";
import { loadCredentials, safeFetch } from "./shared.js";
import type { ProviderDefinition } from "./types.js";

const SUBDOMAIN = /^[a-z0-9-]+$/;

export function zendeskBase(subdomain: string): string {
  const host = subdomain.trim().toLowerCase();
  if (!SUBDOMAIN.test(host)) throw new Error("Zendesk subdomain must match ^[a-z0-9-]+$.");
  return `https://${host}.zendesk.com`;
}

function authHeader(email: string, token: string): string {
  return `Basic ${Buffer.from(`${email}/token:${token}`).toString("base64")}`;
}

function verifyZendesk(raw: string, headers: Record<string, string>, secret: string): boolean {
  const signature = headers["x-zendesk-webhook-signature"];
  const timestamp = headers["x-zendesk-webhook-signature-timestamp"];
  if (!signature || !timestamp || !secret) return false;
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}${raw}`).digest("base64");
  const left = Buffer.from(expected);
  const right = Buffer.from(signature.trim());
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

type Ticket = {
  id?: number | string;
  subject?: string;
  description?: string;
  status?: string;
  url?: string;
  requester?: { name?: string; email?: string };
};

function ticketOf(payload: unknown): Ticket | null {
  const body = (payload ?? {}) as { ticket?: Ticket; detail?: Ticket };
  const ticket = body.ticket ?? body.detail;
  if (!ticket?.id) return null;
  return ticket;
}

export async function createIssueFromZendeskTicket(ticketId: string): Promise<{ id: string; created: boolean }> {
  const creds = await loadCredentials("zendesk");
  if (!creds) throw new Error("Zendesk is not connected.");
  const base = zendeskBase(String(creds.meta.subdomain ?? ""));
  const email = String(creds.secrets.email ?? "");
  const token = creds.secrets.apiToken ?? "";
  const response = await safeFetch(`${base}/api/v2/tickets/${encodeURIComponent(ticketId)}.json`, {
    headers: { Authorization: authHeader(email, token), Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`Zendesk ticket lookup failed (${response.status}).`);
  const body = (await response.json()) as { ticket?: Ticket };
  const ticket = body.ticket;
  if (!ticket?.id) throw new Error("Zendesk ticket was empty.");
  const url = ticket.url || `${base}/agent/tickets/${ticket.id}`;
  const requester = ticket.requester?.name || ticket.requester?.email || "unknown requester";
  return createIssueFromExternal({
    provider: "zendesk",
    externalId: String(ticket.id),
    externalUrl: url,
    title: ticket.subject || `Zendesk ticket ${ticket.id}`,
    description: `Requester: ${requester}\n${ticket.description || ""}`.trim(),
    labels: ["zendesk"],
    kind: "ticket",
  });
}

export const zendeskProvider: ProviderDefinition = {
  id: "zendesk",
  slug: "zendesk",
  label: "Zendesk",
  category: "Customer Experience",
  description: "Turn Zendesk tickets into Cline issues. Completing a linked issue can add a private note and, if enabled, solve the ticket.",
  authType: "api_key",
  docsUrl: "https://developer.zendesk.com/api-reference/ticketing/introduction/",
  fields: [
    { key: "subdomain", label: "Subdomain", secret: false, required: true, placeholder: "acme", help: "Host is https://<subdomain>.zendesk.com. Letters, digits, and hyphens only." },
    { key: "email", label: "Agent email", secret: false, required: true },
    { key: "apiToken", label: "API token", secret: true, required: true },
    { key: "webhookSigningSecret", label: "Webhook signing secret", secret: true, required: true, help: "From the Zendesk webhook, or GET /api/v2/webhooks/<id>/signing_secret. Cline verifies X-Zendesk-Webhook-Signature as base64 HMAC-SHA256 of timestamp + body." },
    { key: "solveOnComplete", label: "Solve ticket when the Cline issue is completed", secret: false, required: false, kind: "select", options: [{ value: "off", label: "Off (default)" }, { value: "on", label: "Set status to solved" }] },
  ],
  capabilities: ["read", "write", "webhook"],
  webhook: {
    signature: "hmac-sha256",
    header: "X-Zendesk-Webhook-Signature",
    events: ["ticket.created", "ticket.updated"],
    userProvidedSecret: true,
    instructions: "Point a Zendesk webhook at the URL below for ticket created and updated. Sign with a secret you paste here. Cline checks X-Zendesk-Webhook-Signature-Timestamp and X-Zendesk-Webhook-Signature (base64 HMAC-SHA256 of timestamp concatenated with the raw body).",
  },
  async test(ctx) {
    const token = ctx.secrets.apiToken?.trim();
    const email = String(ctx.meta.email ?? ctx.secrets.email ?? "").trim();
    if (!token || !email) return { ok: false, message: "Email and API token are required." };
    let base: string;
    try {
      base = zendeskBase(String(ctx.meta.subdomain ?? ""));
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Invalid subdomain." };
    }
    const response = await safeFetch(`${base}/api/v2/users/me.json`, {
      headers: { Authorization: authHeader(email, token), Accept: "application/json" },
    });
    if (!response.ok) return { ok: false, message: `Zendesk rejected the credentials (${response.status}).` };
    return { ok: true, message: "Zendesk API token works." };
  },
  async handleWebhook(ctx) {
    const secret = ctx.secrets.webhookSigningSecret || ctx.webhookSecret || "";
    if (!verifyZendesk(ctx.rawBody, ctx.headers, secret)) return { handled: false, message: "Zendesk signature mismatch." };
    const event = ctx.event || "";
    const ticket = ticketOf(ctx.payload);
    if (!ticket?.id) return { handled: true, message: "Ignored event." };
    if (event && !event.includes("ticket")) return { handled: true, message: "Ignored event." };
    const id = String(ticket.id);
    const base = zendeskBase(String(ctx.meta.subdomain ?? ""));
    const url = `${base}/agent/tickets/${id}`;
    const requester = ticket.requester?.name || ticket.requester?.email || "unknown requester";
    const existing = await findIssueByExternalKey(`zendesk:${id}`);
    let issueId = existing?.id;
    if (!issueId) {
      const created = await createIssueFromExternal({
        provider: "zendesk",
        externalId: id,
        externalUrl: url,
        title: ticket.subject || `Zendesk ticket ${id}`,
        description: `Requester: ${requester}\n${ticket.description || ""}`.trim(),
        labels: ["zendesk"],
        kind: "ticket",
      });
      issueId = created.id;
    } else {
      await recordInboxSafe(issueId, `Zendesk ticket ${id} updated (${ticket.status || "unknown"}) from ${requester}. ${url}`);
    }
    await recordAudit({ action: "zendesk.webhook", entityType: "integration", entityId: "zendesk", metadata: { event, issueId, ticketId: id } });
    return { handled: true, issueIds: [issueId] };
  },
  async onIssueEvent(ctx) {
    const links = (await listExternalLinks(ctx.issueId)).filter((link) => link.repoFullName === "ext/zendesk" && link.kind === "ticket");
    if (links.length === 0) return;
    const email = String(ctx.meta.email ?? ctx.secrets.email ?? "");
    const token = ctx.secrets.apiToken ?? "";
    const base = zendeskBase(String(ctx.meta.subdomain ?? ""));
    const issue = await getIssueById(ctx.issueId);
    const solve = String(ctx.meta.solveOnComplete ?? "") === "on";
    for (const link of links) {
      const ticket: { comment: { body: string; public: boolean }; status?: string } = {
        comment: { body: `Cline issue completed${issue?.title ? `: ${issue.title}` : ""}.`, public: false },
      };
      if (solve) ticket.status = "solved";
      const response = await safeFetch(`${base}/api/v2/tickets/${encodeURIComponent(link.externalId)}.json`, {
        method: "PUT",
        headers: { Authorization: authHeader(email, token), Accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({ ticket }),
      });
      if (!response.ok) throw new Error(`Zendesk note failed (${response.status}).`);
    }
    await recordAudit({ action: "zendesk.issue_completed", entityType: "issue", entityId: ctx.issueId, metadata: { tickets: links.length, solve } });
  },
};
