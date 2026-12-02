import { getSession } from "@/lib/auth";
import { CALENDAR_STATE_COOKIE, calendarAuthorizeUrl, calendarState, getCalendarCredentials, newCalendarStateNonce } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const SETTINGS_PATH = "/settings/account/connections";

/** Any active member. Starts Google OAuth with the client id/secret they saved (or the server env fallback). */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login", request.url));
  const credentials = await getCalendarCredentials(session.user.id);
  if (!credentials) {
    const target = new URL(SETTINGS_PATH, request.url);
    target.searchParams.set("calendar_error", "not_configured");
    return NextResponse.redirect(target);
  }
  const nonce = newCalendarStateNonce();
  const response = NextResponse.redirect(calendarAuthorizeUrl(credentials, calendarState(session.user.id, nonce)));
  response.cookies.set(CALENDAR_STATE_COOKIE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/integrations/google-calendar",
    maxAge: 600,
  });
  return response;
}
