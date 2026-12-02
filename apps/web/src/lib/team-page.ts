import { getSession } from "@/lib/auth";
import { getTeamByKey, listTeamsForUser, type TeamRecord } from "@cline/db";

export async function loadVisibleTeam(key: string): Promise<{ team: TeamRecord | null; allowed: boolean }> {
  const session = await getSession();
  const team = await getTeamByKey(key);
  if (!session || !team || team.archivedAt) return { team: null, allowed: false };
  const visible = await listTeamsForUser({ id: session.user.id, role: session.user.role });
  return { team, allowed: visible.some((item) => item.id === team.id) };
}
