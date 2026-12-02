import { createHmac, timingSafeEqual } from "node:crypto";
import { applyExternalStateTransition, findIssueByExternalKey, updateIssue } from "@cline/db";
import { recordAudit } from "../fanout.js";
import { createIssueFromExternal, recordInboxSafe } from "./issue-notes.js";
import { safeFetch } from "./shared.js";
import type { ProviderDefinition, ProviderIssueEventContext } from "./types.js";

const BASE = "https://api.incident.io";

export function verifySvix(raw: string, headers: Record<string, string>, secret: string): boolean {
  const id = headers["svix-id"];
  const ts = headers["svix-timestamp"];
  const sig = headers["svix-signature"];
  if (!id || !ts || !sig || !secret.startsWith("whsec_")) return false;
  const age = Math.abs(Date.now() / 1000 - Number(ts));
  if (!Number.isFinite(age) || age > 300) return false;
  const key = Buffer.from(secret.slice("whsec_".length), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${ts}.${raw}`).digest("base64");
  const parts = sig.split(" ");
  return parts.some((part) => {
    const value = part.startsWith("v1,") ? part.slice(3) : "";
    if (!value) return false;
    const left = Buffer.from(value);
    const right = Buffer.from(expected);
    if (left.length !== right.length) return false;
    return timingSafeEqual(left, right);
  });
}

function priorityOf(severity: string): string {
  const name = severity.toLowerCase();
  if (name.includes("critical")) return "urgent";
  if (name.includes("major")) return "high";
  if (name.includes("minor")) return "medium";
  return "medium";
}

function stateOf(status: string): "In Progress" | "Done" | null {
  const name = status.toLowerCase();
  if (name.includes("closed") || name === "done") return "Done";
  if (["triage", "investigating", "fixing", "monitoring", "started"].some((part) => name.includes(part))) return "In Progress";
  return null;
}

export const incidentIoProvider: ProviderDefinition = {
  id: "incident_io",
  slug: "incident-io",
  label: "incident.io",
  category: "Observability",
  description: "Sync public incidents into Cline issues. Completing the Cline issue does not write back to incident.io.",
  authType: "api_key",
  docsUrl: "https://api-docs.incident.io/",
  fields: [
    { key: "apiKey", label: "API key", secret: true, required: true, help: "From incident.io settings. Requests go to https://api.incident.io." },
    { key: "webhookSigningSecret", label: "Webhook signing secret", secret: true, required: true, help: "Svix secret starting with whsec_ from the incident.io webhook endpoint." },
  ],
  capabilities: ["read", "webhook"],
  webhook: {
    signature: "hmac-sha256",
    header: "svix-signature",
    events: ["public_incident.incident_created_v2", "public_incident.incident_updated_v2", "public_incident.incident_status_updated_v2"],
    userProvidedSecret: true,
    instructions: "Create an incident.io webhook, paste its whsec_ signing secret above, and subscribe to public incident created, updated, and status updated events. Cline verifies svix-id, svix-timestamp, and svix-signature. Completing the linked Cline issue does not update incident.io.",
  },
  async test(ctx) {
    const key = ctx.secrets.apiKey?.trim();
    if (!key) return { ok: false, message: "API key is required." };
    const headers = { Authorization: `Bearer ${key}`, Accept: "application/json" };
    let response = await safeFetch(`${BASE}/v1/severities`, { headers });
    if (!response.ok) response = await safeFetch(`${BASE}/v2/incidents?page_size=1`, { headers });
    if (!response.ok) return { ok: false, message: `incident.io rejected the key (${response.status}).` };
    return { ok: true, message: "incident.io API key works." };
  },
  async handleWebhook(ctx) {
    const secret = ctx.secrets.webhookSigningSecret || ctx.webhookSecret || "";
    if (!verifySvix(ctx.rawBody, ctx.headers, secret)) return { handled: false, message: "Svix signature mismatch." };
    const body = (ctx.payload ?? {}) as {
      event_type?: string;
      public_incident?: { id?: string; name?: string; permalink?: string; severity?: { name?: string }; incident_status?: { name?: string } };
    };
    const event = body.event_type || ctx.event;
    if (!event.startsWith("public_incident.incident_")) return { handled: true, message: "Ignored event." };
    const incident = body.public_incident;
    if (!incident?.id) return { handled: false, message: "Missing incident." };
    const priority = priorityOf(incident.severity?.name ?? "");
    const state = stateOf(incident.incident_status?.name ?? "");
    const existing = await findIssueByExternalKey(`incident_io:${incident.id}`);
    let issueId = existing?.id;
    if (!issueId) {
      const created = await createIssueFromExternal({
        provider: "incident_io",
        externalId: incident.id,
        externalUrl: incident.permalink,
        title: incident.name || `Incident ${incident.id}`,
        priority,
        labels: ["incident.io"],
      });
      issueId = created.id;
    } else {
      await updateIssue({ id: issueId, priority });
      await recordInboxSafe(issueId, `incident.io ${event}: ${incident.incident_status?.name || "updated"} (${incident.severity?.name || "severity unknown"}).`);
    }
    if (state) await applyExternalStateTransition(issueId, state);
    await recordAudit({ action: "incident_io.webhook", entityType: "integration", entityId: "incident_io", metadata: { event, issueId } });
    return { handled: true, issueIds: [issueId] };
  },
  async onIssueEvent(_ctx: ProviderIssueEventContext) {
    // Completing a linked Cline issue does not update incident.io.
  },
};
