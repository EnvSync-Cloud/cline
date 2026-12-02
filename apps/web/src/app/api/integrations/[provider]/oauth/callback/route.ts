import { cookies } from "next/headers";
import { getSession } from "@/lib/auth";
import { OAUTH_STATE_COOKIE, exchangeOAuthCode, oauthSpec, readOAuthState, recordAudit } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  const session = await getSession();
  if (!session || session.user.role !== "admin") return NextResponse.redirect(new URL("/login", request.url));
  const { provider } = await context.params;
  const spec = oauthSpec(provider);
  if (!spec) return NextResponse.json({ error: "Unknown integration." }, { status: 404 });
  const url = new URL(request.url);
  const cookie = (await cookies()).get(OAUTH_STATE_COOKIE)?.value;
  const state = readOAuthState(url.searchParams.get("state") ?? undefined, cookie);
  if (!state || state.provider !== spec.id) return NextResponse.json({ error: "Invalid OAuth state." }, { status: 400 });
  const code = url.searchParams.get("code");
  if (!code) return NextResponse.json({ error: "Missing code." }, { status: 400 });
  try {
    await exchangeOAuthCode(spec, code);
    await recordAudit({ actorId: session.user.id, action: "integration.oauth_connected", entityType: "integration", entityId: spec.id });
    return NextResponse.redirect(new URL("/settings/integrations", request.url));
  } catch (error) {
    const message = error instanceof Error ? error.message : "OAuth failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
