import { getSession } from "@/lib/auth";
import { getTeamByKey, type TeamRecord } from "@cline/db";
import type { TeamLite } from "@/components/settings/team-settings-ui";

export type TeamContext = { team: TeamRecord; lite: TeamLite; viewerId: string; isAdmin: boolean };

/** Resolve the `[key]` route param to an active team the viewer can administer. */
export async function loadTeamContext(key: string): Promise<TeamContext | null> {
  const session = await getSession();
  if (!session) return null;
  const team = await getTeamByKey(key);
  if (!team || team.archivedAt) return null;
  return {
    team,
    lite: { id: team.id, name: team.name, key: team.key, color: team.color, icon: team.icon },
    viewerId: session.user.id,
    isAdmin: session.user.role === "admin",
  };
}

/** The workflow that applies to a team: its own team-scoped workflow, else the workspace default. */
export function pickTeamWorkflow<T extends { id: string; scope: string; teamId: string | null; isDefault: boolean }>(workflows: T[], teamId: string): { workflow: T | null; own: boolean } {
  const own = workflows.find((workflow) => workflow.scope === "team" && workflow.teamId === teamId);
  if (own) return { workflow: own, own: true };
  return { workflow: workflows.find((workflow) => workflow.isDefault) ?? workflows[0] ?? null, own: false };
}
