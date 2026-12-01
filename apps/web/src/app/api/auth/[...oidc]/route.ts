import { NextResponse } from "next/server";

// TODO: OIDC SSO + SMTP invite-gated allowlist.
// - Handle the OIDC authorization-code flow (login, callback, logout, session).
// - Gate access with an invite table; reject users who have no valid invite.
// - Send single-use SMTP invite links; do not add self-serve signup.
// Left for local Grok CLI TeachX. Do not implement the real auth flow here.

export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    { error: "Not implemented", todo: "OIDC SSO + SMTP invite-gated allowlist" },
    { status: 501 },
  );
}

export async function POST(): Promise<NextResponse> {
  return NextResponse.json(
    { error: "Not implemented", todo: "OIDC SSO + SMTP invite-gated allowlist" },
    { status: 501 },
  );
}
