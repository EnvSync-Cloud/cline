import { NextResponse } from "next/server";

// TODO: signed GitHub PR/branch webhook.
// - Verify the GitHub signature against GITHUB_WEBHOOK_SECRET.
// - Handle pull request and branch events and drive issue state transitions.
// Left for local Grok CLI TeachX. Do not implement webhook verification or sync here.

export async function POST(): Promise<NextResponse> {
  return NextResponse.json(
    { error: "Not implemented", todo: "signed GitHub PR/branch webhook" },
    { status: 501 },
  );
}
