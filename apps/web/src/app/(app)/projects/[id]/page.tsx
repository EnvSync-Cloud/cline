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

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const { tab } = await searchParams;
  const session = await getSession();
  if (!session) notFound();
  const project = await getProject(id);
  if (!project) notFound();
  const [statuses, teams, members, labels, workflows, docs, activity] = await Promise.all([
    listProjectStatuses(),
    listTeamsForUser({ id: session.user.id, role: session.user.role }),
    listMembers(),
    listLabels({ scope: "project" }),
    listWorkflows(),
    listDocsByScope({ projectId: id }),
    loadActivity(id, project.milestones.map((milestone) => milestone.id)),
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
      viewerId={session.user.id}
      isAdmin={session.user.role === "admin"}
    />
  );
}
