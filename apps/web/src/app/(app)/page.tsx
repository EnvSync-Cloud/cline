import { KanbanBoard } from "@/components/kanban/board";
import { getSession } from "@/lib/auth";
import { pathForHomeView } from "@/lib/home-view";
import type { WorkflowState } from "@cline/config";
import { getBoardData, getPreferences } from "@cline/db";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function BoardPage({
  searchParams,
}: {
  searchParams: Promise<{ board?: string; team?: string; project?: string; view?: string; scope?: string; assignee?: string; palette?: string; compose?: string }>;
}) {
  const session = await getSession();
  const params = await searchParams;
  const pinned = Boolean(params.board || params.team || params.project || params.view || params.scope || params.assignee || params.palette || params.compose);
  if (session?.user && !pinned) {
    const preferences = await getPreferences(session.user.id);
    const target = await pathForHomeView(preferences.defaultHomeView, session.user);
    if (target !== "/") redirect(target);
  }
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
    actorId: session?.user.id,
    cardMeta: true,
  });
  return <KanbanBoard initial={data} />;
}
