import { TeamEstimates } from "@/components/settings/team-estimates";
import { TeamNotFound } from "@/components/settings/team-not-found";
import { loadTeamContext } from "@/lib/team-settings-data";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const ctx = await loadTeamContext((await params).key);
  if (!ctx) return <TeamNotFound />;
  return <TeamEstimates team={ctx.team} lite={ctx.lite} isAdmin={ctx.isAdmin} />;
}
