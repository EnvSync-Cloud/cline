import { CycleSettingsForm } from "@/components/cycles/cycle-settings";
import { CycleList } from "@/components/cycles/cycle-list";
import { summarizeCycles } from "@/components/cycles/cycle-data";
import { getSession } from "@/lib/auth";
import { loadVisibleTeam } from "@/lib/team-page";
import { getBoardData, getTeamCycleSettings, listTeamCycles, runCycleJob } from "@cline/db";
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
  const items = summarizeCycles(cycles, board.issues, [{ id: team.id, name: team.name, color: team.color }], new Date().toISOString().slice(0, 10));
  return (
    <CycleList title="Cycles" team={{ name: team.name, color: team.color, key: team.key }} items={items}>
      <details open={!settings.enabled || cycles.length === 0} className="group/settings border-b border-white/[0.06]">
        <summary className="flex h-9 cursor-pointer list-none items-center gap-2 px-6 text-[13px] text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
          <span className="transition-transform group-open/settings:rotate-90">›</span>
          Cycle settings
        </summary>
        <div className="max-w-[320px] px-6 pb-5 pt-1">
          <CycleSettingsForm teamId={team.id} settings={settings} />
        </div>
      </details>
    </CycleList>
  );
}
