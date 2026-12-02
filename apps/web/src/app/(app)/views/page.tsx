import { Crumb, PillTab, SubHeader, TopBar } from "@/components/linear/chrome";
import { NewViewButton, ViewsTable } from "@/components/views/views-index";
import { getSession } from "@/lib/auth";
import { assertCanReadView, listMembers, listTeams, listViews, type ViewItem } from "@cline/db";
import { Star } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function ViewsPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const session = await getSession();
  if (!session) return null;
  const { type } = await searchParams;
  const [views, teams, members] = await Promise.all([listViews(), listTeams(), listMembers()]);
  const visible: ViewItem[] = [];
  for (const view of views) {
    try {
      await assertCanReadView(view, session.user.id, session.user.role);
      visible.push(view);
    } catch {
      // Hidden personal views stay off this list.
    }
  }
  const owners = Object.fromEntries(members.map((member) => [member.id, { name: member.name || member.email, avatarUrl: member.avatarUrl }]));
  return (
    <section className="flex min-h-full flex-col">
      <TopBar actions={<NewViewButton teams={teams} />}>
        <Crumb current>Views</Crumb>
        <Star className="ml-1 h-3.5 w-3.5 text-muted-foreground" />
      </TopBar>
      <SubHeader>
        <PillTab href="/views" active={type !== "projects"}>
          Issues
        </PillTab>
        <PillTab href="/views?type=projects" active={type === "projects"}>
          Projects
        </PillTab>
      </SubHeader>
      <ViewsTable views={type === "projects" ? [] : visible} owners={owners} />
    </section>
  );
}
