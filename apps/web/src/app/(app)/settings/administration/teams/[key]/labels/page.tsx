import { TeamLabels } from "@/components/settings/team-labels";
import { listLabels } from "@cline/db";
import { TeamNotFound } from "@/components/settings/team-not-found";
import { loadTeamContext } from "@/lib/team-settings-data";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const ctx = await loadTeamContext((await params).key);
  if (!ctx) return <TeamNotFound />;
  const all = await listLabels({ scope: "issue", teamId: ctx.team.id, includeArchived: false });
  return <TeamLabels team={ctx.lite} labels={all.filter((label) => label.teamId === ctx.team.id)} inheritedCount={all.filter((label) => label.teamId === null).length} />;
}
