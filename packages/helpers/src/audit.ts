export type AuditEvent = {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
};

export function buildAuditEvent(input: {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}): AuditEvent {
  const action = input.action.trim();
  const entityType = input.entityType.trim();
  if (!action || !entityType) {
    throw new Error("audit event requires action and entityType");
  }
  return {
    actorId: input.actorId ?? null,
    action,
    entityType,
    entityId: input.entityId ?? null,
    metadata: input.metadata ?? {},
  };
}
