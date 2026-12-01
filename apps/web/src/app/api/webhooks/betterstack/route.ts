import { NextResponse } from "next/server";

// TODO: signed Better Stack incident webhook.
// - Verify the request signature against BETTERSTACK_WEBHOOK_SECRET.
// - Auto-create incident issues in Postgres.
// Left for local Grok CLI TeachX. Do not implement webhook verification or issue creation here.

export async function POST(): Promise<NextResponse> {
  return NextResponse.json(
    { error: "Not implemented", todo: "signed Better Stack incident webhook" },
    { status: 501 },
  );
}
