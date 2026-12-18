import { getSession } from "@/lib/auth";
import { OAUTH_STATE_COOKIE, authorizeRedirect, newOAuthNonce, oauthSpec, signOAuthState } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ provider: string }> }) {
  const session = await getSession();
  if (!session || session.user.role !== "admin") return NextResponse.json({ error: "Admin only." }, { status: 403 });
  const { provider } = await context.params;
  const spec = oauthSpec(provider);
  if (!spec) return NextResponse.json({ error: "Unknown integration." }, { status: 404 });
  if (!spec.clientId() || !spec.clientSecret()) {
    const hint = spec.id === "google_sheets" ? "Configure GOOGLE_SHEETS_CLIENT_ID." : "OAuth client is not configured.";
    return NextResponse.json({ error: hint }, { status: 400 });
  }
  const nonce = newOAuthNonce();
  const state = signOAuthState(`${spec.id}:${nonce}`);
  const response = NextResponse.redirect(authorizeRedirect(spec, state));
  response.cookies.set(OAUTH_STATE_COOKIE, nonce, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/integrations", maxAge: 600 });
  return response;
}
