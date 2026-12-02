import { ViewList } from "@/components/views/view-editor";
import { loadVisibleTeam } from "@/lib/team-page";
import { assertCanReadView, listTeams, listViews } from "@cline/db";
import { getSession } from "@/lib/auth";
import { EmptyState } from "@cline/ui";

export const dynamic = "force-dynamic";

export default async function TeamViewsPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const session = await getSession();
  const { team, allowed } = await loadVisibleTeam(key);
  if (!team || !session) return <EmptyState title="Team not found" description="This shortcode is not an active team." />;
  if (!allowed) return <EmptyState title="Private team" description="You do not have access to this team." />;
  const [views, teams] = await Promise.all([listViews(), listTeams()]);
  const visible = [];
  for (const view of views) {
    if (view.teamId !== team.id && view.scope !== "workspace") continue;
    try {
      await assertCanReadView(view, session.user.id, session.user.role);
      visible.push(view);
    } catch {
      // Personal views belonging to someone else stay hidden.
    }
  }
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">{team.name} views</h1>
      </header>
      <ViewList views={visible} teams={teams} />
    </section>
  );
}
