import { Crumb, CrumbSep, IconButton, PillTab, SubHeader, TopBar } from "@/components/linear/chrome";
import { ProjectsTable } from "@/components/projects/projects-table";
import { ProjectForm } from "@/components/workspace/project-form";
import { loadVisibleTeam } from "@/lib/team-page";
import { getBoardData, listProjectTemplates, listProjects, listTeams, runStatsJob } from "@cline/db";
import { EmptyState } from "@cline/ui";
import { Box, ListFilter, PanelRight, SlidersHorizontal } from "lucide-react";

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
    <section className="flex min-h-full flex-col">
      <TopBar actions={<ProjectForm teams={teams} members={board.members} templates={templates} defaultTeamId={team.id} />}>
        <Crumb href={`/teams/${team.key}/issues`}>
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: team.color }} />
          {team.name}
        </Crumb>
        <CrumbSep />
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
        <PillTab href={`/teams/${team.key}/projects`} active>
          <Box className="h-3.5 w-3.5" />
          All projects
        </PillTab>
      </SubHeader>
      <ProjectsTable projects={projects} />
    </section>
  );
}
