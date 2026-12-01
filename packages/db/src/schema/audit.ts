// TODO: Drizzle schema for append-only `audit_logs`. Zero `tenant_id`.
// - audit_logs: insert-only; never update or delete rows in normal operation
// - Source of outbound Discord and email audit fan-out
// Left for local Grok CLI TeachX. Do not implement the real table here.

export {};
