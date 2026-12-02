import { PulseFeed, type PulseFeedItem } from "@/components/pulse/pulse-feed";
import { getSession } from "@/lib/auth";
import { listMembers, listProjectUpdates, listProjects, listTeamsForUser } from "@cline/db";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function PulsePage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const [updates, projects, teams, members] = await Promise.all([
    listProjectUpdates(),
    listProjects(),
    listTeamsForUser({ id: session.user.id, role: session.user.role }),
    listMembers(),
  ]);

  const memberById = new Map(members.map((member) => [member.id, member]));
  const projectById = new Map(projects.map((project) => [project.id, project]));
  const viewer = memberById.get(session.user.id);
  const viewerTeamIds = viewer?.teams.map((team) => team.id) ?? teams.map((team) => team.id);

  const items: PulseFeedItem[] = updates.map((update) => {
    const project = projectById.get(update.projectId);
    const author = update.authorId ? memberById.get(update.authorId) : undefined;
    return {
      id: update.id,
      projectId: update.projectId,
      projectName: project?.name ?? "Untitled project",
      projectIcon: project?.icon ?? null,
      projectColor: project?.color ?? "#5e6ad2",
      teamId: project?.teamId ?? null,
      teamIds: project?.teamIds ?? [],
      authorName: author?.name || author?.email || update.authorName || "Someone",
      authorAvatarUrl: author?.avatarUrl ?? null,
      health: update.health,
      bodyMd: update.bodyMd,
      createdAt: update.createdAt,
      issueCount: project?.issueCount ?? 0,
      leadId: project?.leadId ?? null,
    };
  });

  return (
    <PulseFeed
      items={items}
      viewerId={session.user.id}
      viewerTeamIds={viewerTeamIds}
      hasProjects={projects.length > 0}
      teams={teams.map((team) => ({ id: team.id, name: team.name, key: team.key }))}
      projects={projects.map((project) => ({ id: project.id, name: project.name, teamIds: project.teamIds ?? (project.teamId ? [project.teamId] : []) }))}
    />
  );
}
