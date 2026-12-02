import { getEnv, INVITE_LINK_COOKIE, INVITE_TTL_SECONDS } from "@cline/config";
import { previewInviteLink } from "@cline/db";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function originOf(request: Request): string {
  const requestUrl = new URL(request.url);
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").split(",")[0]?.trim() ?? "";
  const hostname = host.replace(/:\d+$/, "").replace(/^\[|\]$/g, "").toLowerCase();
  if (host && hostname !== "0.0.0.0") {
    const proto = (request.headers.get("x-forwarded-proto") ?? requestUrl.protocol.replace(":", "")).split(",")[0]?.trim();
    return `${proto}://${host}`;
  }
  return getEnv().APP_ORIGIN.replace(/\/$/, "");
}

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const preview = token ? await previewInviteLink(decodeURIComponent(token)) : { ok: false as const };
  const origin = originOf(request);
  if (!preview.ok) return NextResponse.redirect(new URL("/login?error=invite", origin));
  const response = NextResponse.redirect(new URL("/api/auth/login", origin));
  response.cookies.set(INVITE_LINK_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: INVITE_TTL_SECONDS,
  });
  return response;
}
