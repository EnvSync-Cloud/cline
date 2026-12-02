import { ProjectDetailView } from "@/components/projects/project-detail";
import { getSession } from "@/lib/auth";
import { getProject, listLabels, listMembers, listProjectStatuses, listTeams, listWorkflows } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) notFound();
  const project = await getProject(id);
  if (!project) notFound();
  const [statuses, teams, members, labels, workflows] = await Promise.all([
    listProjectStatuses(),
    listTeams(),
    listMembers(),
    listLabels({ scope: "project" }),
    listWorkflows(),
  ]);
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">{project.name}</h1>
      </header>
      <ProjectDetailView
        project={project}
        statuses={statuses}
        teams={teams}
        members={members.filter((member) => member.status === "active").map((member) => ({ id: member.id, name: member.name, email: member.email, role: member.role }))}
        labels={labels}
        workflows={workflows}
        isAdmin={session.user.role === "admin"}
      />
    </section>
  );
}
