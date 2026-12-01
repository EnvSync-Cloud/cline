// TODO: outbound Discord webhook audit fan-out.
// - Post append-only `audit_logs` events to DISCORD_WEBHOOK_URL.
// Left for local Grok CLI TeachX. Do not implement Discord delivery here.

export async function sendAuditToDiscord(_event: unknown): Promise<void> {
  throw new Error("Not implemented: Discord audit webhook fan-out");
}
