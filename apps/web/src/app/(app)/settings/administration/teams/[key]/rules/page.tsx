import { TeamRules } from "@/components/settings/team-rules";
import { getWorkspaceSettings } from "@cline/db";
import { TeamNotFound } from "@/components/settings/team-not-found";
import { loadTeamContext } from "@/lib/team-settings-data";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const ctx = await loadTeamContext((await params).key);
  if (!ctx) return <TeamNotFound />;
  const settings = await getWorkspaceSettings();
  return <TeamRules team={ctx.lite} branchAutoLink={settings.branchAutoLink} repoSyncEnabled={settings.repoSyncEnabled} isAdmin={ctx.isAdmin} />;
}
