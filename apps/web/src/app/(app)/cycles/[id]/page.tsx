import { CycleDetail } from "@/components/cycles/cycle-detail";
import { computeVelocity, summarizeCycles } from "@/components/cycles/cycle-data";
import { getSession } from "@/lib/auth";
import { cycleBurnup, getBoardData, getCycle, listCycles, listTeamCycles, listTeams, runCycleJob } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function CyclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) notFound();
  await runCycleJob().catch(() => undefined);
  const cycle = await getCycle(id);
  if (!cycle) notFound();
  const [points, board, teams, siblings, teamBoard] = await Promise.all([
    cycleBurnup(id),
    getBoardData({ cycleId: id, actorId: session.user.id }),
    listTeams(),
    cycle.teamId ? listTeamCycles(cycle.teamId) : listCycles(),
    cycle.teamId ? getBoardData({ teamId: cycle.teamId, actorId: session.user.id }) : Promise.resolve(null),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const team = cycle.teamId ? teams.find((item) => item.id === cycle.teamId) : undefined;
  // Rolling velocity over the team's last three completed cycles, derived from existing issue data only.
  const velocity = teamBoard ? computeVelocity(summarizeCycles(siblings, teamBoard.issues, [], today)) : null;
  return (
    <CycleDetail
      cycle={cycle}
      team={team ? { name: team.name, key: team.key, color: team.color } : null}
      issues={board.issues}
      points={points.map((point) => ({ day: point.day, scope: point.scope, started: point.started, completed: point.completed }))}
      today={today}
      cycles={siblings}
      actorName={session.user.name ?? "you"}
      velocity={velocity}
    />
  );
}
