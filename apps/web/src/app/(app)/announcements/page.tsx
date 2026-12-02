import { AnnouncementBoard } from "@/components/announcements/announcement-board";
import { getSession } from "@/lib/auth";
import { listAnnouncements, listProjects, listTeams } from "@cline/db";
import Link from "next/link";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

const SCOPES = ["workspace", "team", "project"] as const;

export default async function AnnouncementsPage({ searchParams }: { searchParams: Promise<{ scope?: string; team?: string; project?: string }> }) {
  const session = await getSession();
  if (!session) notFound();
  const query = await searchParams;
  const [teams, projects] = await Promise.all([listTeams(), listProjects()]);
  const scope = SCOPES.includes(query.scope as (typeof SCOPES)[number]) ? (query.scope as (typeof SCOPES)[number]) : query.team ? "team" : query.project ? "project" : undefined;
  const teamId = teams.some((team) => team.id === query.team) ? query.team ?? null : null;
  const projectId = projects.some((project) => project.id === query.project) ? query.project ?? null : null;
  const items = await listAnnouncements({
    userId: session.user.id,
    scope,
    teamId: scope === "team" || teamId ? teamId : undefined,
    projectId: scope === "project" || projectId ? projectId : undefined,
  });
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center gap-3 border-b border-border px-4">
        <h1 className="text-sm font-medium">Announcements</h1>
        <Link href="/announcements" className="text-xs text-muted-foreground">
          All
        </Link>
        <Link href="/announcements?scope=workspace" className="text-xs text-muted-foreground">
          Workspace
        </Link>
        {teamId ? (
          <Link href={`/announcements?scope=team&team=${teamId}`} className="text-xs underline">
            Team
          </Link>
        ) : null}
        {projectId ? (
          <Link href={`/announcements?scope=project&project=${projectId}`} className="text-xs underline">
            Project
          </Link>
        ) : null}
      </header>
      <AnnouncementBoard items={items} scope={scope ?? "workspace"} teamId={teamId} projectId={projectId} teams={teams.map((team) => ({ id: team.id, name: team.name }))} projects={projects.map((project) => ({ id: project.id, name: project.name }))} />
    </section>
  );
}
