import { getSession } from "@/lib/auth";
import { createIssueFromSentryUrl } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session || session.user.role !== "admin") return NextResponse.json({ error: "Admin only." }, { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { url?: string };
  if (!body.url) return NextResponse.json({ error: "url is required." }, { status: 400 });
  try {
    return NextResponse.json(await createIssueFromSentryUrl(body.url));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Sentry import failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
