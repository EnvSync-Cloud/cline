import { ProjectDetailView, type ProjectActivityEvent } from "@/components/projects/project-detail";
import { getSession } from "@/lib/auth";
import { getDb, getProject, listDocsByScope, listLabels, listMembers, listProjectStatuses, listTeamsForUser, listWorkflows } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

async function loadActivity(projectId: string, milestoneIds: string[]): Promise<ProjectActivityEvent[]> {
  try {
    const rows = await getDb().query.auditLogs.findMany({
      where: (table, { and, eq, inArray, or }) =>
        milestoneIds.length > 0
          ? or(and(eq(table.entityType, "project"), eq(table.entityId, projectId)), and(eq(table.entityType, "project_milestone"), inArray(table.entityId, milestoneIds)))
          : and(eq(table.entityType, "project"), eq(table.entityId, projectId)),
      orderBy: (table, { asc }) => [asc(table.createdAt)],
      limit: 200,
    });
    return rows.map((row) => ({ id: row.id, actorId: row.actorId, action: row.action, entityId: row.entityId, metadata: row.metadata ?? {}, createdAt: row.createdAt.toISOString() }));
  } catch {
    return [];
  }
}

async function loadMilestoneStats(projectId: string): Promise<Record<string, { total: number; done: number }>> {
  try {
    const db = getDb();
    const links = await db.query.issueProjects.findMany({ where: (table, { eq }) => eq(table.projectId, projectId), columns: { issueId: true, milestoneId: true } });
    const linked = links.filter((link) => link.milestoneId);
    if (linked.length === 0) return {};
    const issueRows = await db.query.issues.findMany({
      where: (table, { and, inArray, isNull }) => and(inArray(table.id, linked.map((link) => link.issueId)), isNull(table.trashedAt)),
      columns: { id: true, state: true },
    });
    const state = new Map(issueRows.map((row) => [row.id, row.state]));
    const stats: Record<string, { total: number; done: number }> = {};
    for (const link of linked) {
      if (!link.milestoneId || !state.has(link.issueId)) continue;
      const entry = (stats[link.milestoneId] ??= { total: 0, done: 0 });
      entry.total += 1;
      if (state.get(link.issueId) === "Done") entry.done += 1;
    }
    return stats;
  } catch {
    return {};
  }
}

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const { tab } = await searchParams;
  const session = await getSession();
  if (!session) notFound();
  const project = await getProject(id);
  if (!project) notFound();
  const [statuses, teams, members, labels, workflows, docs, activity, milestoneStats] = await Promise.all([
    listProjectStatuses(),
    listTeamsForUser({ id: session.user.id, role: session.user.role }),
    listMembers(),
    listLabels({ scope: "project" }),
    listWorkflows(),
    listDocsByScope({ projectId: id }),
    loadActivity(id, project.milestones.map((milestone) => milestone.id)),
    loadMilestoneStats(id),
  ]);
  return (
    <ProjectDetailView
      tab={tab === "activity" ? "activity" : "overview"}
      project={project}
      statuses={statuses}
      teams={teams.map((team) => ({ id: team.id, name: team.name, key: team.key, color: team.color, icon: team.icon, issueCount: team.issueCount }))}
      members={members
        .filter((member) => member.status === "active")
        .map((member) => ({ id: member.id, name: member.name, email: member.email, avatarUrl: member.avatarUrl, teamIds: member.teams.map((team) => team.id) }))}
      labels={labels}
      workflows={workflows.map((workflow) => ({ id: workflow.id, name: workflow.name }))}
      docs={docs.map((doc) => ({ id: doc.id, title: doc.title, icon: doc.icon, updatedAt: doc.updatedAt }))}
      activity={activity}
      milestoneStats={milestoneStats}
      viewerId={session.user.id}
      isAdmin={session.user.role === "admin"}
    />
  );
}
