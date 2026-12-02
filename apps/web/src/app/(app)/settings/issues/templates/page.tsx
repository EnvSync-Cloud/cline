import { IssueTemplateManager } from "@/components/settings/issue-template-manager";
import { getSession } from "@/lib/auth";
import { listIssueTemplates, listLabels, listMembers, listProjects, listTeams } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function IssueTemplatesPage() {
  const session = await getSession();
  if (!session) return null;
  const [templates, labels, teams, members, projects] = await Promise.all([
    listIssueTemplates({ includeArchived: true }),
    listLabels({ scope: "issue", includeArchived: false }),
    listTeams(),
    listMembers(),
    listProjects(),
  ]);
  return (
    <IssueTemplateManager
      templates={templates}
      labels={labels}
      teams={teams}
      projects={projects}
      members={members.filter((member) => member.status === "active").map((member) => ({ id: member.id, name: member.name, email: member.email, role: member.role }))}
      actorName={session.user.name || session.user.email}
    />
  );
}
