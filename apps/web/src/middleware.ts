import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "cline_session";

const PUBLIC_PREFIXES = ["/login", "/suspended", "/join", "/api/auth/login", "/api/auth/callback", "/api/auth/invite", "/api/auth/dev", "/api/auth/logout", "/api/auth/passkeys/login", "/api/auth/whoami", "/api/auth/calendar/callback", "/api/webhooks/", "/api/internal/cron/", "/p/"];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix))) return NextResponse.next();
  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  const oidcConfigured = Boolean(process.env.OIDC_ISSUER_URL);
  const devAuth = process.env.NODE_ENV !== "production" && !oidcConfigured;
  if (hasSession || devAuth) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const login = request.nextUrl.clone();
  login.pathname = "/login";
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
