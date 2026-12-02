import { TeamCycles } from "@/components/settings/team-cycles";
import { getTeamCycleSettings } from "@cline/db";
import { TeamNotFound } from "@/components/settings/team-not-found";
import { loadTeamContext } from "@/lib/team-settings-data";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const ctx = await loadTeamContext((await params).key);
  if (!ctx) return <TeamNotFound />;
  return <TeamCycles team={ctx.lite} settings={await getTeamCycleSettings(ctx.team.id)} isAdmin={ctx.isAdmin} />;
}
