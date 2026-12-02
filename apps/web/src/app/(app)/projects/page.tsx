import { Crumb, IconButton, PillTab, SubHeader, TopBar } from "@/components/linear/chrome";
import { ProjectsTable } from "@/components/projects/projects-table";
import { ProjectForm } from "@/components/workspace/project-form";
import { getSession } from "@/lib/auth";
import { getBoardData, listProjectTemplates, listProjects, listTeams, runStatsJob } from "@cline/db";
import { Box, ListFilter, PanelRight, SlidersHorizontal } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  const session = await getSession();
  if (!session) return null;
  const { team } = await searchParams;
  await runStatsJob().catch(() => undefined);
  const [projects, teams, board, templates] = await Promise.all([listProjects(team), listTeams(), getBoardData(), listProjectTemplates()]);
  return (
    <section className="flex min-h-full flex-col">
      <TopBar actions={<ProjectForm teams={teams} members={board.members} templates={templates} />}>
        <Crumb current>Projects</Crumb>
      </TopBar>
      <SubHeader
        actions={
          <>
            <IconButton label="Filter">
              <ListFilter />
            </IconButton>
            <IconButton label="Display options">
              <SlidersHorizontal />
            </IconButton>
            <IconButton label="Toggle details">
              <PanelRight />
            </IconButton>
          </>
        }
      >
        <PillTab href="/projects" active>
          <Box className="h-3.5 w-3.5" />
          All projects
        </PillTab>
      </SubHeader>
      <ProjectsTable projects={projects} />
    </section>
  );
}
