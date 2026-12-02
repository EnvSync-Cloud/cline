import { backToGithubSettings, readGithubStateCookie } from "@/lib/github-connect";
import { getSession } from "@/lib/auth";
import { convertManifest, readGithubState, recordAudit } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** GitHub redirects here with `code` after the app is created. Exchanges it, stores credentials encrypted, then sends the admin to install the app. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state");
  const userId = readGithubState("manifest", state, readGithubStateCookie(request, "manifest"));
  const session = await getSession();
  if (!userId || !session || session.user.id !== userId || session.user.role !== "admin") return backToGithubSettings(request, "app_state_invalid", "manifest");
  const code = url.searchParams.get("code");
  if (!code) return backToGithubSettings(request, "app_missing_code", "manifest");
  try {
    const app = await convertManifest(code, userId);
    await recordAudit({ actorId: userId, action: "github.app_registered", entityType: "integration", entityId: "github", metadata: { appId: app.appId, slug: app.slug, owner: app.ownerLogin } });
    // Keep the state cookie: GitHub echoes `state` to setup_url after install.
    return NextResponse.redirect(`${app.installUrl}?state=${encodeURIComponent(state ?? "")}`);
  } catch (error) {
    console.error("[github-app] manifest conversion failed", error instanceof Error ? error.message : "failed");
    return backToGithubSettings(request, "app_conversion_failed", "manifest");
  }
}
