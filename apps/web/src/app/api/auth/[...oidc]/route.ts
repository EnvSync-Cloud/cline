import { devAuthEnabled, SESSION_COOKIE, SESSION_TTL_SECONDS } from "@cline/config";
import { createSession, ensureDevUser } from "@cline/db";
import { generateSessionToken } from "@cline/helpers";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

export async function GET(request: Request, context: { params: Promise<{ oidc: string[] }> }): Promise<NextResponse> {
  const { oidc } = await context.params;
  const segment = oidc[0] ?? "";
  if (segment === "dev") {
    if (!devAuthEnabled()) {
      return NextResponse.json({ error: "Development sign-in is disabled" }, { status: 404 });
    }
    const user = await ensureDevUser();
    const token = generateSessionToken();
    await createSession(user.id, token, new Date(Date.now() + SESSION_TTL_SECONDS * 1000));
    const current = new URL(request.url);
    const referer = request.headers.get("referer");
    let nextPath = "/";
    if (referer) {
      const target = new URL(referer);
      if (target.origin === current.origin && !target.pathname.startsWith("/api/auth")) {
        nextPath = `${target.pathname}${target.search}`;
      }
    }
    const response = NextResponse.redirect(new URL(nextPath, current.origin));
    response.cookies.set(SESSION_COOKIE, token, cookieOptions());
    return response;
  }
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function POST(): Promise<NextResponse> {
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}
