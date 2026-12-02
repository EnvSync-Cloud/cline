import { ScopeView } from "@/components/docs/scope-view";
import { getSession } from "@/lib/auth";
import { listDocsByScope, listProjects, listTeamMembers } from "@cline/db";
import { EmptyState } from "@cline/ui";

export const dynamic = "force-dynamic";

export default async function ProjectDocsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) return null;
  const projects = await listProjects();
  const project = projects.find((item) => item.id === id);
  if (!project) return <EmptyState title="Project not found" description="This project is not in the workspace." />;
  const [docs, members] = await Promise.all([
    listDocsByScope({ projectId: project.id }),
    project.teamId ? listTeamMembers(project.teamId) : Promise.resolve([]),
  ]);
  const people = members.map((member) => ({ id: member.userId, name: member.name, email: member.email, role: member.role }));
  if (project.leadId && !people.some((person) => person.id === project.leadId)) {
    people.unshift({ id: project.leadId, name: project.leadName, email: project.leadName ?? "", role: "lead" });
  }
  return (
    <ScopeView
      kind="project"
      title={`${project.name} documents`}
      summary={project.summary || "Documents in this project, grouped by folder."}
      teamId={project.teamId}
      projectId={project.id}
      docs={docs}
      members={people}
    />
  );
}
