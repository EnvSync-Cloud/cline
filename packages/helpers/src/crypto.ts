// TODO: HMAC signature verification & single-use invite token generation.
// - Shared by GitHub / Better Stack webhook verification.
// - Invite tokens are single-use and bound to the invites table.
// Left for local Grok CLI TeachX. Do not implement crypto here.

export function verifyHmacSha256(_payload: string | Buffer, _signature: string, _secret: string): boolean {
  throw new Error("Not implemented: HMAC signature verification");
}

export function generateInviteToken(): string {
  throw new Error("Not implemented: single-use invite token generation");
}
