// TODO: GitHub webhook HMAC signature verification & PR/branch sync.
// - Verify payloads against GITHUB_WEBHOOK_SECRET (see also `@cline/helpers` crypto).
// - Handle pull request and branch events and drive issue state transitions.
// Left for local Grok CLI TeachX. Do not implement webhook verification or sync here.

export async function verifyGitHubSignature(
  _payload: string | Buffer,
  _signature: string,
): Promise<boolean> {
  throw new Error("Not implemented: GitHub webhook HMAC verification");
}

export async function syncGitHubEvent(_event: string, _payload: unknown): Promise<void> {
  throw new Error("Not implemented: GitHub PR/branch sync");
}
