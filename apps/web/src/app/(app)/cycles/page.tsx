import { getSession } from "@/lib/auth";
import { listTeamCycles, listTeams, runCycleJob } from "@cline/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function CyclesPage() {
  const session = await getSession();
  if (!session) return null;
  await runCycleJob().catch(() => undefined);
  const [cycles, teams] = await Promise.all([listTeamCycles(), listTeams()]);
  const teamName = new Map(teams.map((team) => [team.id, team.name]));
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">Cycles</h1>
      </header>
      <ul className="mx-auto max-w-3xl px-6 py-6">
        {cycles.map((cycle) => (
          <li key={cycle.id} className="border-b border-border py-3">
            <Link href={`/cycles/${cycle.id}`} className="text-sm hover:underline">
              {cycle.name}
            </Link>
            <p className="text-xs text-muted-foreground">
              {cycle.teamId ? teamName.get(cycle.teamId) : "Workspace"} · {cycle.status}
              {cycle.startsAt ? ` · ${cycle.startsAt.slice(0, 10)}` : ""}
              {cycle.endsAt ? ` – ${cycle.endsAt.slice(0, 10)}` : ""}
            </p>
          </li>
        ))}
        {cycles.length === 0 ? <li className="text-xs text-muted-foreground">Turn cycles on for a team to generate the upcoming set.</li> : null}
      </ul>
    </section>
  );
}
