import { IssueView } from "@/components/issues/issue-view";
import { getSession } from "@/lib/auth";
import { getIssueDetail, listCycles, listLabels, listMembers, listProjects, listTeams } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function IssuePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const session = await getSession();
  if (!session) notFound();
  const detail = await getIssueDetail(decodeURIComponent(key), session.user.id);
  if (!detail) notFound();
  const [labels, projects, teams, members, cycles] = await Promise.all([
    listLabels({ scope: "issue", teamId: detail.issue.teamId || undefined }),
    listProjects(),
    listTeams(),
    listMembers(),
    listCycles(),
  ]);
  return (
    <IssueView
      detail={detail}
      labels={labels}
      projects={projects}
      teams={teams}
      members={members.filter((member) => member.status === "active").map((member) => ({ id: member.id, name: member.name, email: member.email, role: member.role }))}
      cycles={cycles}
    />
  );
}
