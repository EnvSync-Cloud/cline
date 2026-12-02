import { listExternalLinks } from "@cline/db";
import { mapIncidentToIssue, resolveBetterStackIncident, verifyBetterStackSignature } from "../betterstack.js";
import type { ProviderDefinition } from "./types.js";

const API = "https://uptime.betterstack.com/api/v2";

export const betterStackProvider: ProviderDefinition = {
  id: "betterstack",
  slug: "betterstack",
  label: "Better Stack",
  category: "Observability",
  description: "Uptime incidents become Cline issues. Completing the linked issue resolves the Better Stack incident. The static /api/webhooks/betterstack route still verifies BETTERSTACK_WEBHOOK_SECRET.",
  authType: "token",
  docsUrl: "https://betterstack.com/docs/uptime/api/getting-started-with-uptime-api/",
  fields: [
    { key: "apiToken", label: "API token", secret: true, required: true, placeholder: "Bearer token", help: "Better Stack Uptime API token (https://uptime.betterstack.com/api/v2)." },
    { key: "webhookSecret", label: "Webhook secret", secret: true, required: false, help: "Optional. When stored, the generic webhook uses it. Otherwise BETTERSTACK_WEBHOOK_SECRET." },
  ],
  capabilities: ["read", "write", "webhook"],
  webhook: {
    signature: "hmac-sha256",
    header: "x-signature",
    events: ["incident"],
    userProvidedSecret: true,
    instructions: "Point Better Stack at either /api/webhooks/betterstack (env secret) or this generic URL. Signature header is x-signature (HMAC-SHA256 of the raw body). A stored webhook secret overrides the env secret for the generic route only.",
  },
  async test(ctx) {
    const token = (ctx.secrets.apiToken || "").trim();
    if (!token) return { ok: false, message: "API token is required." };
    const response = await fetch(`${API}/monitors?per_page=1`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) return { ok: false, message: `Better Stack rejected the token (${response.status}).` };
    return { ok: true, message: "Better Stack monitors are reachable." };
  },
  async handleWebhook(ctx) {
    const secret = (ctx.secrets.webhookSecret || "").trim() || ctx.webhookSecret || null;
    const signature = ctx.headers["x-signature"] || ctx.headers["X-Signature"] || "";
    if (!(await verifyBetterStackSignature(ctx.rawBody, signature, secret))) return { handled: false, message: "Bad Better Stack signature." };
    const issue = await mapIncidentToIssue(ctx.payload, ctx.rawBody);
    return { handled: true, issueIds: issue ? [issue.id] : [], message: issue ? "Mapped incident." : "Ignored test payload." };
  },
  async onIssueEvent(ctx) {
    const token = (ctx.secrets.apiToken || "").trim();
    if (!token) return;
    const links = await listExternalLinks(ctx.issueId);
    const ids = links.filter((link) => link.repoFullName === "ext/betterstack").map((link) => link.externalId);
    for (const id of ids) await resolveBetterStackIncident(token, id);
  },
};

