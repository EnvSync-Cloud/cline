// TODO: single-use SMTP invite links & audit email delivery.
// - Send single-use invite links (no self-serve signup).
// - Deliver outbound audit-log emails to AUDIT_EMAIL_TO.
// Left for local Grok CLI TeachX. Do not implement SMTP here.

export async function sendInviteEmail(_to: string, _inviteToken: string): Promise<void> {
  throw new Error("Not implemented: single-use SMTP invite link delivery");
}

export async function sendAuditEmail(_event: unknown): Promise<void> {
  throw new Error("Not implemented: audit email delivery");
}
