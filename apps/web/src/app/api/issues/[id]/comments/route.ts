import { getSession } from "@/lib/auth";
import { createIssueComment, getIssueById, listIssueComments } from "@cline/db";
import { recordAudit } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY = 20_000;

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Invalid issue id" }, { status: 400 });
  const comments = await listIssueComments(id);
  return NextResponse.json({ comments, viewer: { id: session.user.id, role: session.user.role } });
}

export async function POST(request: Request, context: Context) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Invalid issue id" }, { status: 400 });
  const payload = (await request.json().catch(() => null)) as { body?: unknown } | null;
  const body = typeof payload?.body === "string" ? payload.body.trim() : "";
  if (!body) return NextResponse.json({ error: "Comment cannot be empty" }, { status: 400 });
  if (body.length > MAX_BODY) return NextResponse.json({ error: "Comment is too long" }, { status: 400 });
  const issue = await getIssueById(id);
  if (!issue) return NextResponse.json({ error: "Issue not found" }, { status: 404 });
  const comment = await createIssueComment({ issueId: id, authorId: session.user.id, body });
  try {
    await recordAudit({
      actorId: session.user.id,
      action: "issue.comment_created",
      entityType: "issue",
      entityId: id,
      metadata: { commentId: comment.id, number: issue.number },
    });
  } catch (error) {
    console.error("[audit]", error instanceof Error ? error.message : error);
  }
  return NextResponse.json({ comment }, { status: 201 });
}
