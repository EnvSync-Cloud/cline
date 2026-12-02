import { ProjectsTable } from "@/components/projects/projects-table";
import { ProjectForm } from "@/components/workspace/project-form";
import { loadVisibleTeam } from "@/lib/team-page";
import { getBoardData, listProjectTemplates, listProjects, listTeams, runStatsJob } from "@cline/db";
import { EmptyState } from "@cline/ui";

export const dynamic = "force-dynamic";

export default async function TeamProjectsPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { team, allowed } = await loadVisibleTeam(key);
  if (!team) return <EmptyState title="Team not found" description="This shortcode is not an active team." />;
  if (!allowed) return <EmptyState title="Private team" description="You do not have access to this team." />;
  await runStatsJob().catch(() => undefined);
  const [projects, teams, board, templates] = await Promise.all([
    listProjects(team.id),
    listTeams(),
    getBoardData({ teamId: team.id }),
    listProjectTemplates(),
  ]);
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center justify-between border-b border-border px-4">
        <h1 className="text-sm font-medium">{team.name} projects</h1>
        <ProjectForm teams={teams} members={board.members} templates={templates} defaultTeamId={team.id} />
      </header>
      <ProjectsTable projects={projects} />
    </section>
  );
}
