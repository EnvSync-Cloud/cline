import { ViewList } from "@/components/views/view-editor";
import { getSession } from "@/lib/auth";
import { assertCanReadView, listTeams, listViews } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function ViewsPage() {
  const session = await getSession();
  if (!session) return null;
  const [views, teams] = await Promise.all([listViews(), listTeams()]);
  const visible = [];
  for (const view of views) {
    try {
      await assertCanReadView(view, session.user.id, session.user.role);
      visible.push(view);
    } catch {
      // Hidden personal views stay off this list.
    }
  }
  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">Views</h1>
      </header>
      <ViewList views={visible} teams={teams} />
    </section>
  );
}
