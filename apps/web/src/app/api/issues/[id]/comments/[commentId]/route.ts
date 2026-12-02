import { getSession } from "@/lib/auth";
import { deleteIssueComment, getIssueComment } from "@cline/db";
import { recordAudit } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Context = { params: Promise<{ id: string; commentId: string }> };

export async function DELETE(_request: Request, context: Context) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id, commentId } = await context.params;
  if (!UUID.test(id) || !UUID.test(commentId)) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const comment = await getIssueComment(commentId);
  if (!comment || comment.issueId !== id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (comment.authorId !== session.user.id && session.user.role !== "admin") {
    return NextResponse.json({ error: "Only the author or an admin can delete this comment" }, { status: 403 });
  }
  await deleteIssueComment(commentId);
  try {
    await recordAudit({
      actorId: session.user.id,
      action: "issue.comment_deleted",
      entityType: "issue",
      entityId: id,
      metadata: { commentId },
    });
  } catch (error) {
    console.error("[audit]", error instanceof Error ? error.message : error);
  }
  return NextResponse.json({ ok: true });
}
