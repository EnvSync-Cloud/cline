import { TeamNotFound } from "@/components/settings/team-not-found";
import { TeamOverview } from "@/components/settings/team-overview";
import { estimateSummary } from "@/lib/estimate-labels";
import { loadTeamContext, pickTeamWorkflow } from "@/lib/team-settings-data";
import { getTeamCycleSettings, getWorkspaceSettings, listIssueTemplates, listLabels, listTeamMembers, listWorkflows, listTeamsForUser } from "@cline/db";

export const dynamic = "force-dynamic";

const SUBTITLES = {
  public: "Accessible to all workspace members",
  restricted: "Accessible to team members and members of the parent team",
  private: "Accessible to team members only",
} as const;

export default async function TeamOverviewPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const ctx = await loadTeamContext(key);
  if (!ctx) return <TeamNotFound />;
  const { team, lite } = ctx;
  const [members, labels, workflows, templates, cycles, settings, teams] = await Promise.all([
    listTeamMembers(team.id),
    listLabels({ scope: "issue", teamId: team.id }),
    listWorkflows(),
    listIssueTemplates({ teamId: team.id }),
    getTeamCycleSettings(team.id),
    getWorkspaceSettings(),
    listTeamsForUser({ id: ctx.viewerId, role: ctx.isAdmin ? "admin" : "member" }),
  ]);
  const { workflow } = pickTeamWorkflow(workflows, team.id);
  const parent = team.parentTeamId ? teams.find((item) => item.id === team.parentTeamId) : null;
  const subTeams = teams.filter((item) => item.parentTeamId === team.id).length;
  const hierarchy = parent ? `Under ${parent.name}` : subTeams > 0 ? `${subTeams} sub-${subTeams === 1 ? "team" : "teams"}` : "None";
  return (
    <TeamOverview
      team={lite}
      data={{
        subtitle: SUBTITLES[team.visibility],
        memberCount: members.length,
        hierarchy,
        labelCount: labels.filter((label) => label.teamId === team.id).length,
        statusCount: workflow?.states.length ?? 0,
        estimates: estimateSummary(team.estimateScale).split(" (")[0] ?? "Not used",
        rulesOn: Number(settings.branchAutoLink) + Number(settings.repoSyncEnabled),
        templateCount: templates.filter((template) => template.teamId === team.id).length,
        cyclesOn: cycles.enabled,
        isMember: members.some((member) => member.userId === ctx.viewerId),
        isAdmin: ctx.isAdmin,
      }}
    />
  );
}
