import { auditLogs, getDb, getWorkspaceSettings } from "@cline/db";
import { buildAuditEvent, type AuditEvent } from "@cline/helpers";
import { sendAuditToDiscord } from "./discord.js";
import { sendAuditEmail } from "./smtp.js";

export type AuditSender = (event: AuditEvent) => Promise<void>;

export type RecordAuditOptions = {
  /** Discord and email run after return. The audit row insert is still awaited. */
  background?: boolean;
};

function fanoutError(error: unknown): void {
  console.error("[audit] fan-out failed", error instanceof Error ? error.message : error);
}

/** Deliver an already-built event. Default senders are Discord and email. */
export async function dispatchAuditFanout(
  event: AuditEvent,
  options?: { background?: boolean; senders?: AuditSender[] },
): Promise<void> {
  const senders = options?.senders ?? [sendAuditToDiscord, sendAuditEmail];
  if (options?.background) {
    for (const send of senders) {
      void Promise.resolve()
        .then(() => send(event))
        .catch(fanoutError);
    }
    return;
  }
  const results = await Promise.allSettled(senders.map((send) => send(event)));
  for (const result of results) {
    if (result.status === "rejected") fanoutError(result.reason);
  }
}

export async function recordAudit(input: {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}, options?: RecordAuditOptions): Promise<AuditEvent> {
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
  await dispatchAuditFanout(event, { background: options?.background });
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
