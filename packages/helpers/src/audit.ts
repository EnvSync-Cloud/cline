// TODO: structured audit event builder for append-only `audit_logs`.
// - Events are insert-only and fan out to Discord and email.
// Left for local Grok CLI TeachX. Do not implement the event shape or writers here.

export type AuditEventStub = null;

export function buildAuditEvent(_input: unknown): AuditEventStub {
  throw new Error("Not implemented: structured audit event builder");
}
