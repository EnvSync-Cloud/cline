import { getSession } from "@/lib/auth";
import { getGithubMemberLink, getStoredGithubApp, githubOAuthConfigured, githubOAuthRedirectUri, publicWebhookOrigin, summarizeGithubApp } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

async function loadStatus(userId: string, isAdmin: boolean) {
  const [app, member] = await Promise.all([getStoredGithubApp(), getGithubMemberLink(userId)]);
  const webhookOrigin = publicWebhookOrigin();
  return {
    isAdmin,
    app: app ? summarizeGithubApp(app) : null,
    appWebhookUrl: webhookOrigin ? `${webhookOrigin}/api/webhooks/github` : null,
    member,
    oauth: { configured: githubOAuthConfigured(), callbackUrl: githubOAuthRedirectUri() },
  };
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await loadStatus(session.user.id, session.user.role === "admin"), { headers: { "cache-control": "no-store" } });
}
