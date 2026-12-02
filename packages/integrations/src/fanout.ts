import { auditLogs, getDb, getWorkspaceSettings } from "@cline/db";
import { buildAuditEvent, type AuditEvent } from "@cline/helpers";
import { sendAuditToDiscord } from "./discord.js";
import { sendAuditEmail } from "./smtp.js";

export async function recordAudit(input: {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<AuditEvent> {
  const event = buildAuditEvent(input);
  await getDb().insert(auditLogs).values({
    actorId: event.actorId,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    metadata: event.metadata,
  });
  const approved = await externalChannelAllowed(event.action);
  if (!approved) return event;
  const results = await Promise.allSettled([sendAuditToDiscord(event), sendAuditEmail(event)]);
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("[audit] fan-out failed", result.reason instanceof Error ? result.reason.message : result.reason);
    }
  }
  return event;
}

/** Empty allow-list preserves the previous behaviour: every stored event may leave the process. */
async function externalChannelAllowed(action: string): Promise<boolean> {
  try {
    const settings = await getWorkspaceSettings();
    if (settings.approvedEvents.length === 0) return true;
    return settings.approvedEvents.includes(action);
  } catch (error) {
    console.error("[audit] approved-events lookup failed", error instanceof Error ? error.message : error);
    return true;
  }
}
