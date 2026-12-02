import { Crumb, CrumbSep, PillTab, SubHeader, TopBar } from "@/components/linear/chrome";
import { NewViewButton, ViewsTable } from "@/components/views/views-index";
import { loadVisibleTeam } from "@/lib/team-page";
import { assertCanReadView, listMembers, listTeams, listViews, type ViewItem } from "@cline/db";
import { getSession } from "@/lib/auth";
import { EmptyState, Emoji } from "@cline/ui";
import { Star } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function TeamViewsPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ type?: string }> }) {
  const { key } = await params;
  const { type } = await searchParams;
  const session = await getSession();
  const { team, allowed } = await loadVisibleTeam(key);
  if (!team || !session) return <EmptyState title="Team not found" description="This shortcode is not an active team." />;
  if (!allowed) return <EmptyState title="Private team" description="You do not have access to this team." />;
  const [views, teams, members] = await Promise.all([listViews(), listTeams(), listMembers()]);
  const visible: ViewItem[] = [];
  for (const view of views) {
    if (view.teamId !== team.id && view.scope !== "workspace") continue;
    try {
      await assertCanReadView(view, session.user.id, session.user.role);
      visible.push(view);
    } catch {
      // Personal views belonging to someone else stay hidden.
    }
  }
  const owners = Object.fromEntries(members.map((member) => [member.id, { name: member.name || member.email, avatarUrl: member.avatarUrl }]));
  const base = `/teams/${team.key}/views`;
  return (
    <section className="flex min-h-full flex-col">
      <TopBar actions={<NewViewButton teams={teams} defaultTeamId={team.id} />}>
        <Crumb href={`/teams/${team.key}/issues`}>
          {team.icon ? <Emoji value={team.icon} className="text-[12px] leading-none" /> : <span className="h-2.5 w-2.5 rounded-sm" style={{ background: team.color }} />}
          {team.name}
        </Crumb>
        <CrumbSep />
        <Crumb current>Views</Crumb>
        <Star className="ml-1 h-3.5 w-3.5 text-muted-foreground" />
      </TopBar>
      <SubHeader>
        <PillTab href={base} active={type !== "projects"}>
          Issues
        </PillTab>
        <PillTab href={`${base}?type=projects`} active={type === "projects"}>
          Projects
        </PillTab>
      </SubHeader>
      <ViewsTable views={type === "projects" ? [] : visible} owners={owners} />
    </section>
  );
}
