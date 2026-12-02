import { loadVisibleTeam } from "@/lib/team-page";
import { listProjects, listSprints, listTeamCycles } from "@cline/db";
import { EmptyState } from "@cline/ui";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function TeamHomePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { team, allowed } = await loadVisibleTeam(key);
  if (!team) return <EmptyState title="Team not found" description="This shortcode is not an active team." />;
  if (!allowed) return <EmptyState title="Private team" description="You do not have access to this team." />;
  const [projects, sprints, cycles] = await Promise.all([listProjects(team.id), listSprints({ teamId: team.id }), listTeamCycles(team.id)]);
  const links = [
    [`/teams/${team.key}/issues`, "Issues"],
    [`/teams/${team.key}/projects`, `Projects (${projects.length})`],
    [`/teams/${team.key}/views`, "Views"],
    [`/teams/${team.key}/sprints`, `Sprints (${sprints.length})`],
    [`/teams/${team.key}/cycles`, `Cycles (${cycles.length})`],
    [`/teams/${team.key}/docs`, "Documents"],
    [`/announcements?scope=team&team=${team.id}`, "Announcements"],
  ];
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">{team.name}</h1>
      </header>
      <ul className="mx-auto grid max-w-3xl gap-2 px-6 py-6 sm:grid-cols-2">
        {links.map(([href, label]) => (
          <li key={href}>
            <Link href={href} className="block rounded-md border border-border px-3 py-3 text-sm hover:bg-accent">
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
