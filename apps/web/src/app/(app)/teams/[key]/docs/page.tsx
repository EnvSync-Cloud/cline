import { ScopeView } from "@/components/docs/scope-view";
import { loadVisibleTeam } from "@/lib/team-page";
import { listDocsByScope, listProjects, listTeamMembers } from "@cline/db";
import { EmptyState } from "@cline/ui";

export const dynamic = "force-dynamic";

export default async function TeamDocsPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { team, allowed } = await loadVisibleTeam(key);
  if (!team) return <EmptyState title="Team not found" description="This shortcode is not an active team." />;
  if (!allowed) return <EmptyState title="Private team" description="You do not have access to this team's documents." />;
  const [docs, members, projects] = await Promise.all([listDocsByScope({ teamId: team.id }), listTeamMembers(team.id), listProjects(team.id)]);
  return (
    <ScopeView
      kind="team"
      title={`${team.name} documents`}
      summary={team.description || `${projects.length} projects in ${team.name}. Documents are grouped by project.`}
      teamId={team.id}
      docs={docs}
      members={members.map((member) => ({ id: member.userId, name: member.name, email: member.email, role: member.role }))}
    />
  );
}
