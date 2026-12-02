import { backToGithubSettings } from "@/lib/github-connect";
import { getSession } from "@/lib/auth";
import { recordAudit, recordGithubInstallation } from "@cline/integrations";

export const dynamic = "force-dynamic";

/**
 * GitHub setup_url. Hit after install and (setup_on_update) after installation changes, so `state`
 * may be absent. The installation is always verified against our app with the App JWT before saving.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const session = await getSession();
  if (!session || session.user.role !== "admin") return backToGithubSettings(request, "app_install_admin_required", "manifest");
  const installationId = Number(url.searchParams.get("installation_id"));
  if (!Number.isSafeInteger(installationId) || installationId <= 0) return backToGithubSettings(request, "app_install_missing", "manifest");
  try {
    const app = await recordGithubInstallation(installationId);
    await recordAudit({
      actorId: session.user.id,
      action: "github.app_installed",
      entityType: "integration",
      entityId: "github",
      metadata: { appId: app.appId, installationId, setupAction: url.searchParams.get("setup_action") ?? null, owner: app.ownerLogin },
    });
    return backToGithubSettings(request, "app_connected", "manifest");
  } catch (error) {
    console.error("[github-app] setup failed", error instanceof Error ? error.message : "failed");
    return backToGithubSettings(request, "app_install_failed", "manifest");
  }
}
