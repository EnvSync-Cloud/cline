import { KanbanBoard } from "@/components/kanban/board";
import { getSession } from "@/lib/auth";
import { getBoardData } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function MyIssuesPage() {
  const session = await getSession();
  const data = await getBoardData({ assigneeId: session?.user.id, scope: "mine" });
  return <KanbanBoard initial={data} />;
}
