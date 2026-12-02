import { listPulse, listTeams } from "@cline/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function PulsePage({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const query = await searchParams;
  const teams = await listTeams();
  const teamId = teams.some((team) => team.id === query.team) ? query.team : null;
  const items = await listPulse(teamId);
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center gap-3 border-b border-border px-4">
        <h1 className="text-sm font-medium">Pulse</h1>
        <Link href="/pulse" className={teamId ? "text-xs text-muted-foreground" : "text-xs underline"}>
          Workspace
        </Link>
        {teams.map((team) => (
          <Link key={team.id} href={`/pulse?team=${team.id}`} className={teamId === team.id ? "text-xs underline" : "text-xs text-muted-foreground"}>
            {team.key}
          </Link>
        ))}
      </header>
      <ul className="mx-auto flex max-w-3xl flex-col gap-2 px-6 py-6">
        {items.length === 0 ? <li className="text-sm text-muted-foreground">No recent activity.</li> : null}
        {items.map((item) => (
          <li key={item.id} className="rounded-md border border-border px-3 py-2">
            {item.href ? (
              <Link href={item.href} className="text-sm hover:underline">
                {item.title}
              </Link>
            ) : (
              <p className="text-sm">{item.title}</p>
            )}
            <p className="text-xs text-muted-foreground">
              {item.detail} · {new Date(item.createdAt).toLocaleString()}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
