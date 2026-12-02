import { getEnv } from "@cline/config";
import { createIssue, createNotifications, ensureLabel, findIssueByExternalKey, listMembers, listRepos, notifyIssueAudience, recordInboxEvent, saveRepo, setIssueLabels, upsertExternalLink } from "@cline/db";
import { sha256Hex, verifyHmacSha256 } from "@cline/helpers";
import { recordAudit } from "./fanout.js";

/** DB-stored secret wins when passed; otherwise BETTERSTACK_WEBHOOK_SECRET. */
export async function verifyBetterStackSignature(payload: string | Buffer, signature: string, secretOverride?: string | null): Promise<boolean> {
  const secret = (secretOverride && secretOverride.trim()) || getEnv().BETTERSTACK_WEBHOOK_SECRET;
  if (!secret) return false;
  return verifyHmacSha256(payload, signature, secret);
}

const API = "https://uptime.betterstack.com/api/v2";

async function betterStackApi(token: string, path: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(path.replace(/^\//, ""), `${API}/`);
  if (url.hostname !== "uptime.betterstack.com") throw new Error("Better Stack host is not allowed.");
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(12_000),
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init.headers ?? {}),
    },
  });
}

export async function listBetterStackIncidents(token: string): Promise<{ id: string; name: string; status: string; url: string | null }[]> {
  const response = await betterStackApi(token, "incidents?per_page=25");
  if (!response.ok) throw new Error(`Better Stack incidents failed (${response.status}).`);
  const body = (await response.json()) as { data?: { id?: string; attributes?: Record<string, unknown> }[] };
  return (body.data ?? []).map((row) => ({
    id: String(row.id ?? ""),
    name: String(row.attributes?.name ?? row.attributes?.cause ?? row.id ?? ""),
    status: String(row.attributes?.status ?? ""),
    url: typeof row.attributes?.url === "string" ? row.attributes.url : null,
  }));
}

export async function acknowledgeBetterStackIncident(token: string, id: string): Promise<void> {
  const response = await betterStackApi(token, `incidents/${encodeURIComponent(id)}/acknowledge`, { method: "POST", body: "{}" });
  if (!response.ok) throw new Error(`Better Stack acknowledge failed (${response.status}).`);
}

export async function resolveBetterStackIncident(token: string, id: string): Promise<void> {
  const response = await betterStackApi(token, `incidents/${encodeURIComponent(id)}/resolve`, { method: "POST", body: "{}" });
  if (!response.ok) throw new Error(`Better Stack resolve failed (${response.status}).`);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function incidentDetails(payload: unknown, raw: string) {
  const body = asRecord(payload) ?? {};
  if (body.event === "test" || body.data === null) return null;
  const data = asRecord(body.data);
  const attributes = asRecord(data?.attributes) ?? asRecord(body.incident);
  const idValue = data?.id ?? body.incident_id ?? body.id;
  const id = typeof idValue === "string" || typeof idValue === "number" ? String(idValue) : sha256Hex(raw).slice(0, 16);
  const titleValue = attributes?.name ?? attributes?.cause ?? body.title ?? body.name;
  const title = typeof titleValue === "string" && titleValue.trim() ? titleValue.trim() : "Better Stack incident";
  const url = typeof attributes?.url === "string" ? attributes.url : typeof body.url === "string" ? body.url : null;
  return { id, title, url };
}

export async function mapIncidentToIssue(payload: unknown, raw = JSON.stringify(payload ?? {})) {
  const incident = incidentDetails(payload, raw);
  if (!incident) return null;
  const externalKey = `betterstack:${incident.id}`;
  const existing = await findIssueByExternalKey(externalKey);
  if (existing) {
    await recordInboxEvent({ source: "betterstack", eventType: "incident", deliveryId: externalKey, issueId: existing.id, payload: { title: incident.title, url: incident.url } });
    return existing;
  }
  const label = await ensureLabel("incident");
  const issue = await createIssue({
    title: `[Incident] ${incident.title}`,
    state: "Todo",
    source: "betterstack",
    externalKey,
    labelIds: [label.id],
  });
  await setIssueLabels(issue.id, [label.id]);
  await recordAudit({
    action: "issue.created",
    entityType: "issue",
    entityId: issue.id,
    metadata: { source: "betterstack", externalKey, url: incident.url },
  });
  const fullName = "ext/betterstack";
  const repo = (await listRepos()).find((row) => row.fullName === fullName) ?? (await saveRepo({ fullName, defaultBranch: "main", syncEnabled: false }));
  await upsertExternalLink({ issueId: issue.id, repoId: repo.id, kind: "incident", externalId: incident.id, url: incident.url, title: incident.title });
  await recordInboxEvent({
    source: "betterstack",
    eventType: "incident",
    deliveryId: externalKey,
    issueId: issue.id,
    payload: { title: incident.title, url: incident.url },
  });
  if (issue.teamId) {
    await notifyIssueAudience({ issueId: issue.id, type: "webhook_event", title: incident.title, eventId: externalKey });
  } else {
    const admins = (await listMembers()).filter((member) => member.role === "admin" && member.status === "active");
    await createNotifications(
      admins.map((admin) => ({
        userId: admin.id,
        type: "webhook_event" as const,
        issueId: issue.id,
        eventId: externalKey,
        payload: { title: incident.title, url: incident.url ? `/issues/CLN-${issue.number}` : null },
      })),
    );
  }
  return issue;
}
