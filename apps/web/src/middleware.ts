import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "cline_session";

const PUBLIC_PREFIXES = ["/login", "/suspended", "/join", "/api/health", "/api/auth/login", "/api/auth/callback", "/api/auth/invite", "/api/auth/dev", "/api/auth/logout", "/api/auth/passkeys/login", "/api/auth/whoami", "/api/auth/calendar/callback", "/api/webhooks/", "/api/internal/cron/", "/api/v1", "/api/analytics", "/api/oauth/token", "/api/oauth/revoke", "/api/oauth/introspect", "/api/oauth/register", "/.well-known/oauth-authorization-server", "/oauth/authorize", "/p/"];

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/oauth/authorize") {
    const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
    if (!hasSession) {
      const next = `${pathname}${search}`;
      const login = request.nextUrl.clone();
      login.pathname = "/login";
      login.search = "";
      const response = NextResponse.redirect(login);
      if (next.startsWith("/oauth/authorize") && !next.includes("\\") && next.length <= 1800) {
        response.cookies.set("cline_return_to", next, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          maxAge: 600,
        });
      }
      return response;
    }
  }
  if (pathname === "/changelog" || pathname.startsWith("/changelog/")) return NextResponse.next();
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
