import { getAccountSession, issueWsToken } from "@/lib/auth";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getAccountSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.status !== "active") return NextResponse.json({ error: "Suspended" }, { status: 403 });
  const token = await issueWsToken(session.user.id);
  return NextResponse.json({ token });
}
