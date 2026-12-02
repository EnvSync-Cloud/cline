import { TeamHierarchy } from "@/components/settings/team-hierarchy";
import { listTeamsForUser } from "@cline/db";
import { TeamNotFound } from "@/components/settings/team-not-found";
import { loadTeamContext } from "@/lib/team-settings-data";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const ctx = await loadTeamContext((await params).key);
  if (!ctx) return <TeamNotFound />;
  const visible = (await listTeamsForUser({ id: ctx.viewerId, role: ctx.isAdmin ? "admin" : "member" })).filter((item) => !item.archivedAt);
  const option = (item: (typeof visible)[number]) => ({ id: item.id, name: item.name, key: item.key, depth: item.depth, color: item.color, icon: item.icon });
  return <TeamHierarchy team={ctx.team} lite={ctx.lite} teams={visible.map(option)} subTeams={visible.filter((item) => item.parentTeamId === ctx.team.id).map(option)} isAdmin={ctx.isAdmin} />;
}
