import { CycleDetail } from "@/components/cycles/cycle-detail";
import { getSession } from "@/lib/auth";
import { cycleBurnup, getBoardData, getCycle, listTeams, runCycleJob } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function CyclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) notFound();
  await runCycleJob().catch(() => undefined);
  const cycle = await getCycle(id);
  if (!cycle) notFound();
  const [points, board, teams] = await Promise.all([cycleBurnup(id), getBoardData({ cycleId: id, actorId: session.user.id }), listTeams()]);
  const team = cycle.teamId ? teams.find((item) => item.id === cycle.teamId) : undefined;
  return (
    <CycleDetail
      cycle={cycle}
      team={team ? { name: team.name, key: team.key, color: team.color } : null}
      issues={board.issues}
      points={points.map((point) => ({ day: point.day, scope: point.scope, started: point.started, completed: point.completed }))}
      today={new Date().toISOString().slice(0, 10)}
    />
  );
}
