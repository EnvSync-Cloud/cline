import { getSession } from "@/lib/auth";
import { createAgentThread, findAgentThreadByContext, listAgentThreads, asAgentContextKind } from "@cline/db";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  title: z.string().max(80).optional(),
  contextKind: z.enum(["issue", "doc", "release", "roadmap"]).optional(),
  contextId: z.string().max(80).optional(),
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(16_000), tools: z.array(z.object({ label: z.string() })).optional() })).max(80).optional(),
});

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL(request.url);
  const kind = asAgentContextKind(url.searchParams.get("contextKind"));
  const contextId = url.searchParams.get("contextId") ?? "";
  if (kind && contextId) {
    const thread = await findAgentThreadByContext(session.user.id, kind, contextId);
    return NextResponse.json({ thread });
  }
  return NextResponse.json({ threads: await listAgentThreads(session.user.id) });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const thread = await createAgentThread({ userId: session.user.id, ...parsed.data, contextKind: parsed.data.contextKind ?? "" });
  return NextResponse.json({ thread });
}
