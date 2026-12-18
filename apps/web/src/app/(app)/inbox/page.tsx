import { InboxView } from "@/components/inbox/inbox-view";
import { IssueView } from "@/components/issues/issue-view";
import { getSession } from "@/lib/auth";
import { getIssueDetail, listCycles, listInbox, listLabels, listMembers, listProjects, listTeams } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ tab?: string; id?: string }> }) {
  const session = await getSession();
  if (!session) notFound();
  const query = await searchParams;
  const tab = query.tab === "other" ? "other" : "priority";
  const items = await listInbox(session.user.id, tab);
  const selected = items.find((item) => item.id === query.id) ?? null;
  let issue = null;
  if (selected?.issueKey) {
    const detail = await getIssueDetail(selected.issueKey, session.user.id);
    if (detail) {
      const [labels, projects, teams, members, cycles] = await Promise.all([
        listLabels({ scope: "issue", teamId: detail.issue.teamId || undefined }),
        listProjects(),
        listTeams(),
        listMembers(),
        listCycles(),
      ]);
      issue = (
        <IssueView
          embedded
          detail={detail}
          labels={labels}
          projects={projects}
          teams={teams}
          members={members.filter((member) => member.status === "active").map((member) => ({ id: member.id, name: member.name, email: member.email, role: member.role }))}
          cycles={cycles}
        />
      );
    }
  }
  return (
    <InboxView tab={tab} items={items} selectedId={selected?.id ?? null}>
      {issue}
    </InboxView>
  );
}
