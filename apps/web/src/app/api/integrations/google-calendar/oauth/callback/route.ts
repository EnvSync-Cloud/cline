import { getAccountSession } from "@/lib/auth";
import { CALENDAR_STATE_COOKIE, exchangeCalendarCode, fetchGoogleAccountEmail, getCalendarCredentials, readCalendarState, recordAudit, saveCalendarTokens } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const SETTINGS_PATH = "/settings/account/connections";

function back(request: Request, param: "calendar" | "calendar_error", value: string) {
  const target = new URL(SETTINGS_PATH, request.url);
  target.searchParams.set(param, value);
  const response = NextResponse.redirect(target);
  response.cookies.set(CALENDAR_STATE_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/api/integrations/google-calendar", maxAge: 0 });
  return response;
}

function readNonce(request: Request): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === CALENDAR_STATE_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const userId = readCalendarState(url.searchParams.get("state"), readNonce(request));
  const session = await getAccountSession();
  if (!userId || !session || session.user.id !== userId || session.user.status !== "active") return back(request, "calendar_error", "state_invalid");
  if (url.searchParams.get("error")) return back(request, "calendar_error", "denied");
  const code = url.searchParams.get("code");
  if (!code) return back(request, "calendar_error", "missing_code");
  try {
    const credentials = await getCalendarCredentials(userId);
    if (!credentials) return back(request, "calendar_error", "not_configured");
    const tokens = await exchangeCalendarCode(code, credentials);
    const email = await fetchGoogleAccountEmail(tokens.accessToken);
    await saveCalendarTokens(userId, tokens, email);
    await recordAudit({ actorId: userId, action: "calendar.connected", entityType: "user", entityId: userId, metadata: { email } });
    return back(request, "calendar", "connected");
  } catch (error) {
    console.error("[calendar] callback failed", error instanceof Error ? error.message : "exchange failed");
    return back(request, "calendar_error", "failed");
  }
}
