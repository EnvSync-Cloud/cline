import { getSession } from "@/lib/auth";
import { calendarAuthorizeUrl, calendarConfigured } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login", request.url));
  if (!calendarConfigured()) return NextResponse.json({ error: "Google Calendar is not configured" }, { status: 503 });
  return NextResponse.redirect(calendarAuthorizeUrl(session.user.id));
}
