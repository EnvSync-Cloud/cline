import { TeamEditor } from "@/components/settings/team-editor";
import { getSession } from "@/lib/auth";
import { getTeamByKey, getTeamCycleSettings, listMembers, listTeamMembers, listTeamsForUser } from "@cline/db";
import { EmptyState } from "@cline/ui";

export const dynamic = "force-dynamic";

export default async function TeamDetailPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const session = await getSession();
  const team = await getTeamByKey(key);
  if (!team || team.archivedAt || !session) return <EmptyState title="Team not found" description="This shortcode is not an active team." />;
  const [members, people, visible, cycleSettings] = await Promise.all([
    listTeamMembers(team.id),
    listMembers(),
    listTeamsForUser({ id: session.user.id, role: session.user.role }),
    getTeamCycleSettings(team.id),
  ]);
  const active = visible.filter((item) => !item.archivedAt);
  return (
    <TeamEditor
      team={team}
      members={members}
      people={people.map((person) => ({ id: person.id, email: person.email, name: person.name, status: person.status }))}
      teams={active.map((item) => ({ id: item.id, name: item.name, key: item.key, depth: item.depth }))}
      children={active.filter((item) => item.parentTeamId === team.id).map((item) => ({ id: item.id, name: item.name, key: item.key, depth: item.depth }))}
      cycleSettings={cycleSettings}
    />
  );
}
