import { ProjectsTable } from "@/components/projects/projects-table";
import { ProjectForm } from "@/components/workspace/project-form";
import { getSession } from "@/lib/auth";
import { getBoardData, listProjectTemplates, listProjects, listTeams, runStatsJob } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const session = await getSession();
  if (!session) return null;
  const { team } = await searchParams;
  await runStatsJob().catch(() => undefined);
  const [projects, teams, board, templates] = await Promise.all([listProjects(team), listTeams(), getBoardData(), listProjectTemplates()]);
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center justify-between border-b border-border px-4">
        <h1 className="text-sm font-medium">Projects</h1>
        <ProjectForm teams={teams} members={board.members} templates={templates} />
      </header>
      <ProjectsTable projects={projects} />
    </section>
  );
}
