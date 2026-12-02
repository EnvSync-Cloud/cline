import { KanbanBoard } from "@/components/kanban/board";
import { getSession } from "@/lib/auth";
import type { WorkflowState } from "@cline/config";
import { getBoardData } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function BoardPage({
  searchParams,
}: {
  searchParams: Promise<{ board?: string; team?: string; project?: string; view?: string; scope?: string; assignee?: string }>;
}) {
  const session = await getSession();
  const params = await searchParams;
  const scope = params.scope ?? null;
  const states: WorkflowState[] | undefined = scope === "active" ? ["Todo", "In Progress"] : undefined;
  const data = await getBoardData({
    boardId: params.board,
    teamId: params.team,
    projectId: params.project,
    viewId: params.view,
    assigneeId: scope === "mine" ? session?.user.id : params.assignee,
    states,
    scope,
  });
  return <KanbanBoard initial={data} />;
}
