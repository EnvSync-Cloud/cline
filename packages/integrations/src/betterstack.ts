import { getEnv } from "@cline/config";
import { createIssue, ensureLabel, findIssueByExternalKey, setIssueLabels } from "@cline/db";
import { sha256Hex, verifyHmacSha256 } from "@cline/helpers";
import { recordAudit } from "./fanout.js";

export async function verifyBetterStackSignature(payload: string | Buffer, signature: string): Promise<boolean> {
  const secret = getEnv().BETTERSTACK_WEBHOOK_SECRET;
  if (!secret) return false;
  return verifyHmacSha256(payload, signature, secret);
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
  if (existing) return existing;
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
  return issue;
}
