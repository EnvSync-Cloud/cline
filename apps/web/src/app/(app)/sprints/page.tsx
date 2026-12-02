import { SprintPlanner } from "@/components/sprints/sprint-planner";
import { getSession } from "@/lib/auth";
import { bindingsForSprintComplete, listSprintBacklog, listSprintIssues, listSprints, listTeams } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function SprintsPage({ searchParams }: { searchParams: Promise<{ team?: string; sprint?: string }> }) {
  const session = await getSession();
  if (!session) return null;
  const params = await searchParams;
  const teams = await listTeams();
  const teamId = params.team && teams.some((team) => team.id === params.team) ? params.team : null;
  const sprints = await listSprints(teamId ? { teamId } : {});
  const sprint = sprints.find((item) => item.id === params.sprint) ?? sprints[0] ?? null;
  const [backlog, sprintIssues, bindings] = await Promise.all([
    teamId ? listSprintBacklog(teamId) : Promise.resolve([]),
    sprint ? listSprintIssues(sprint.id) : Promise.resolve([]),
    bindingsForSprintComplete(sprint?.teamId ?? teamId),
  ]);
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">Sprints</h1>
      </header>
      <SprintPlanner sprints={sprints} teams={teams} teamId={teamId} backlog={backlog} sprint={sprint} sprintIssues={sprintIssues} bindings={bindings} basePath="/sprints" />
    </section>
  );
}
