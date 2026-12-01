import { KanbanBoard } from "@/components/kanban/board";
import { getBoardData } from "@cline/db";

export const dynamic = "force-dynamic";

export default async function BoardPage() {
  const data = await getBoardData();
  return <KanbanBoard initial={data} />;
}
