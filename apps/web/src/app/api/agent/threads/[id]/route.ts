import { getSession } from "@/lib/auth";
import { deleteAgentThread, getAgentThread } from "@cline/db";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await context.params;
  const thread = await getAgentThread(session.user.id, id);
  if (!thread) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ thread });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await context.params;
  await deleteAgentThread(session.user.id, id);
  return NextResponse.json({ ok: true });
}
