import { IssueTemplateManager } from "@/components/settings/issue-template-manager";
import { TeamSubpage } from "@/components/settings/team-settings-ui";
import { getSession } from "@/lib/auth";
import { listIssueTemplates, listLabels, listMembers, listProjects } from "@cline/db";
import { TeamNotFound } from "@/components/settings/team-not-found";
import { loadTeamContext } from "@/lib/team-settings-data";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const ctx = await loadTeamContext((await params).key);
  const session = await getSession();
  if (!ctx || !session) return <TeamNotFound />;
  const [templates, labels, members, projects] = await Promise.all([
    listIssueTemplates({ teamId: ctx.team.id, includeArchived: true }),
    listLabels({ scope: "issue", teamId: ctx.team.id, includeArchived: false }),
    listMembers(),
    listProjects(ctx.team.id),
  ]);
  return (
    <TeamSubpage team={ctx.lite} title="Templates" description="Pre-filled templates for issues. Title and body can use {{date}} and {{user}}.">
      <IssueTemplateManager
        templates={templates}
        labels={labels}
        teams={[{ id: ctx.team.id, name: ctx.team.name, key: ctx.team.key, color: ctx.team.color }]}
        projects={projects}
        members={members.filter((member) => member.status === "active").map((member) => ({ id: member.id, name: member.name, email: member.email, role: member.role }))}
        actorName={session.user.name || session.user.email}
        defaultTeamId={ctx.team.id}
      />
    </TeamSubpage>
  );
}
