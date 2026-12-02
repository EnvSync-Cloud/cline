import { getAccountSession } from "@/lib/auth";
import { saveIntegration } from "@cline/db";
import { encryptSecret } from "@cline/helpers";
import { exchangeCalendarCode, readCalendarState, recordAudit } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function back(request: Request, error?: string) {
  const target = new URL("/settings/account/connections", request.url);
  if (error) target.searchParams.set("error", error);
  return NextResponse.redirect(target);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const userId = readCalendarState(url.searchParams.get("state"));
  const session = await getAccountSession();
  if (!userId || !session || session.user.id !== userId || session.user.status !== "active") return back(request, "calendar");
  const code = url.searchParams.get("code");
  if (!code) return back(request, "calendar");
  try {
    const tokens = await exchangeCalendarCode(code);
    await saveIntegration({
      provider: "google_calendar",
      scope: "user",
      userId,
      accessEnc: encryptSecret(tokens.accessToken),
      refreshEnc: tokens.refreshToken ? encryptSecret(tokens.refreshToken) : undefined,
      status: "connected",
      meta: { expiresAt: tokens.expiresAt },
    });
    await recordAudit({ actorId: userId, action: "calendar.connected", entityType: "user", entityId: userId });
    return back(request);
  } catch (error) {
    console.error("[calendar] callback failed", error instanceof Error ? error.message : "exchange failed");
    return back(request, "calendar");
  }
}
