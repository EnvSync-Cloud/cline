// TODO: Better Stack webhook verification & incident-to-issue mapping.
// - Verify the request signature against BETTERSTACK_WEBHOOK_SECRET.
// - Auto-create incident issues in Postgres.
// Left for local Grok CLI TeachX. Do not implement verification or issue creation here.

export async function verifyBetterStackSignature(
  _payload: string | Buffer,
  _signature: string,
): Promise<boolean> {
  throw new Error("Not implemented: Better Stack webhook verification");
}

export async function mapIncidentToIssue(_payload: unknown): Promise<never> {
  throw new Error("Not implemented: Better Stack incident-to-issue mapping");
}
