import { SprintPlanner } from "@/components/sprints/sprint-planner";
import { loadVisibleTeam } from "@/lib/team-page";
import { bindingsForSprintComplete, listSprintBacklog, listSprintIssues, listSprints, listTeams } from "@cline/db";
import { EmptyState } from "@cline/ui";

export const dynamic = "force-dynamic";

export default async function TeamSprintsPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ sprint?: string }> }) {
  const { key } = await params;
  const query = await searchParams;
  const { team, allowed } = await loadVisibleTeam(key);
  if (!team) return <EmptyState title="Team not found" description="This shortcode is not an active team." />;
  if (!allowed) return <EmptyState title="Private team" description="You do not have access to this team." />;
  const [sprints, teams, backlog, bindings] = await Promise.all([listSprints({ teamId: team.id }), listTeams(), listSprintBacklog(team.id), bindingsForSprintComplete(team.id)]);
  const sprint = sprints.find((item) => item.id === query.sprint) ?? sprints[0] ?? null;
  const sprintIssues = sprint ? await listSprintIssues(sprint.id) : [];
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">{team.name} sprints</h1>
      </header>
      <SprintPlanner sprints={sprints} teams={teams} teamId={team.id} backlog={backlog} sprint={sprint} sprintIssues={sprintIssues} bindings={bindings} basePath={`/teams/${team.key}/sprints`} />
    </section>
  );
}
