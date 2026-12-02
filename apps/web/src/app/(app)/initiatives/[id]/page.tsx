import { InitiativeEditor } from "@/components/initiatives/initiative-board";
import { getSession } from "@/lib/auth";
import { getInitiative, listInitiativeUpdates, listInitiatives, listMembers, listProjects } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function InitiativePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) notFound();
  const initiative = await getInitiative(id);
  if (!initiative) notFound();
  const [initiatives, projects, members, updates] = await Promise.all([listInitiatives(), listProjects(), listMembers(), listInitiativeUpdates(id)]);
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">{initiative.name}</h1>
      </header>
      <InitiativeEditor
        initiative={initiative}
        initiatives={initiatives}
        projects={projects}
        members={members.filter((member) => member.status === "active").map((member) => ({ id: member.id, name: member.name, email: member.email, role: member.role }))}
        updates={updates}
      />
    </section>
  );
}
