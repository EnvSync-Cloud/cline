import { ViewEditor } from "@/components/views/view-editor";
import { getSession } from "@/lib/auth";
import { getView, listTeams, runView } from "@cline/db";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function ViewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) notFound();
  const view = await getView(id);
  if (!view) notFound();
  let issues: Awaited<ReturnType<typeof runView>> = [];
  try {
    issues = await runView(id, session.user.id, session.user.role);
  } catch {
    notFound();
  }
  const teams = await listTeams();
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">{view.name}</h1>
      </header>
      <ViewEditor view={view} issues={issues} teams={teams} isAdmin={session.user.role === "admin"} />
    </section>
  );
}
