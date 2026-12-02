import { KanbanBoard } from "@/components/kanban/board";
import { loadVisibleTeam } from "@/lib/team-page";
import { getBoardData } from "@cline/db";
import { EmptyState } from "@cline/ui";

export const dynamic = "force-dynamic";

export default async function TeamIssuesPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const { team, allowed } = await loadVisibleTeam(key);
  if (!team) return <EmptyState title="Team not found" description="This shortcode is not an active team." />;
  if (!allowed) return <EmptyState title="Private team" description="You do not have access to this team's issues." />;
  const data = await getBoardData({ teamId: team.id });
  return <KanbanBoard initial={data} />;
}
