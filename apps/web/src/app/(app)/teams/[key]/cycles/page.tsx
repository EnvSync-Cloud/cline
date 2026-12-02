import { CycleSettingsForm } from "@/components/cycles/cycle-settings";
import { loadVisibleTeam } from "@/lib/team-page";
import { getTeamCycleSettings, listTeamCycles, runCycleJob } from "@cline/db";
import { EmptyState } from "@cline/ui";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function TeamCyclesPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { team, allowed } = await loadVisibleTeam(key);
  if (!team) return <EmptyState title="Team not found" description="This shortcode is not an active team." />;
  if (!allowed) return <EmptyState title="Private team" description="You do not have access to this team." />;
  await runCycleJob().catch(() => undefined);
  const [settings, cycles] = await Promise.all([getTeamCycleSettings(team.id), listTeamCycles(team.id)]);
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">{team.name} cycles</h1>
      </header>
      <div className="mx-auto grid max-w-5xl gap-8 px-6 py-6 md:grid-cols-[280px_1fr]">
        <CycleSettingsForm teamId={team.id} settings={settings} />
        <ul>
          {cycles.map((cycle) => (
            <li key={cycle.id} className="border-b border-border py-3">
              <Link href={`/cycles/${cycle.id}`} className="text-sm hover:underline">
                {cycle.name}
              </Link>
              <p className="text-xs text-muted-foreground">
                {cycle.status}
                {cycle.startsAt ? ` · ${cycle.startsAt.slice(0, 10)}` : ""}
                {cycle.endsAt ? ` – ${cycle.endsAt.slice(0, 10)}` : ""}
              </p>
            </li>
          ))}
          {cycles.length === 0 ? <li className="text-xs text-muted-foreground">No cycles yet.</li> : null}
        </ul>
      </div>
    </section>
  );
}
