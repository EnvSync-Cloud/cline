import { AutomationsHome } from "@/components/automations/automations-home";
import { AutomationToggles } from "@/components/automations/automation-toggles";
import { getSession } from "@/lib/auth";
import { getWorkspaceSettings, listProjectWebhooks, listRepos } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AutomationsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await getSession();
  if (!session) notFound();
  const { tab } = await searchParams;
  const [settings, hooks, repos] = await Promise.all([getWorkspaceSettings(), listProjectWebhooks(), listRepos()]);
  const enabledHooks = hooks.filter((hook) => hook.enabled && hook.hasUrl).length;
  const syncing = repos.filter((repo) => repo.syncEnabled).length;
  return (
    <AutomationsHome tab={tab === "all" ? "all" : "mine"}>
      <AutomationToggles
        branchAutoLink={settings.branchAutoLink}
        repoSyncEnabled={settings.repoSyncEnabled}
        githubAskEnabled={settings.githubAskEnabled}
        isAdmin={session.user.role === "admin"}
        discordHooks={enabledHooks}
        syncingRepos={syncing}
        totalRepos={repos.length}
      />
    </AutomationsHome>
  );
}
