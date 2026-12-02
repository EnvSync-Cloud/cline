import { TeamCycles } from "@/components/cycles/team-cycles";
import { summarizeCycles } from "@/components/cycles/cycle-data";
import { getSession } from "@/lib/auth";
import { loadVisibleTeam } from "@/lib/team-page";
import { cycleBurnup, getBoardData, getTeamCycleSettings, listTeamCycles, runCycleJob } from "@cline/db";
import { EmptyState } from "@cline/ui";

export const dynamic = "force-dynamic";

export default async function TeamCyclesPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { team, allowed } = await loadVisibleTeam(key);
  if (!team) return <EmptyState title="Team not found" description="This shortcode is not an active team." />;
  if (!allowed) return <EmptyState title="Private team" description="You do not have access to this team." />;
  const session = await getSession();
  await runCycleJob().catch(() => undefined);
  const [settings, cycles, board] = await Promise.all([getTeamCycleSettings(team.id), listTeamCycles(team.id), getBoardData({ teamId: team.id, actorId: session?.user.id })]);
  const today = new Date().toISOString().slice(0, 10);
  const items = summarizeCycles(cycles, board.issues, [{ id: team.id, name: team.name, color: team.color }], today);
  // Only the current cycle expands into the full graph, so only its daily snapshots are loaded.
  const charts: Record<string, { day: string; scope: number; started: number; completed: number }[]> = {};
  await Promise.all(
    cycles
      .filter((cycle) => cycle.status === "active")
      .map(async (cycle) => {
        charts[cycle.id] = await cycleBurnup(cycle.id).catch(() => []);
      }),
  );
  return <TeamCycles team={{ id: team.id, name: team.name, color: team.color, key: team.key }} items={items} settings={settings} charts={charts} today={today} />;
}
