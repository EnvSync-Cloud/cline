import { CycleList } from "@/components/cycles/cycle-list";
import { summarizeCycles } from "@/components/cycles/cycle-data";
import { getSession } from "@/lib/auth";
import { getBoardData, listTeamCycles, listTeams, runCycleJob } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function CyclesPage() {
  const session = await getSession();
  if (!session) return null;
  await runCycleJob().catch(() => undefined);
  const [cycles, teams, board] = await Promise.all([listTeamCycles(), listTeams(), getBoardData({ actorId: session.user.id })]);
  const items = summarizeCycles(cycles, board.issues, teams, new Date().toISOString().slice(0, 10));
  return <CycleList title="Cycles" team={null} items={items} />;
}
