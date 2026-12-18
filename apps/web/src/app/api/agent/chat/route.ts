import { streamAgentChat } from "@/lib/agent/chat";
import { AgentConfigError, resolveAgentProvider } from "@/lib/agent/provider";
import { getSession } from "@/lib/auth";
import { appendAgentMessage, asAgentContextKind, createAgentThread, getAgentThread, type AgentContextKind } from "@cline/db";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const schema = z.object({
  threadId: z.string().uuid().optional(),
  contextKind: z.enum(["issue", "doc", "release", "roadmap"]).optional(),
  contextId: z.string().max(80).optional(),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(16_000) }))
    .min(1)
    .max(40),
});

function sse(event: string, data: unknown) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized", message: "Sign in required." }, { status: 401 });
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "bad_request", message: "Invalid JSON." }, { status: 400 });
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "bad_request", message: "Send a user message." }, { status: 400 });
  const lastUser = [...parsed.data.messages].reverse().find((message) => message.role === "user" && message.content.trim());
  if (!lastUser) return NextResponse.json({ error: "bad_request", message: "Send a user message." }, { status: 400 });
  const user = { id: session.user.id, role: session.user.role, name: session.user.name, email: session.user.email };
  const contextKind = asAgentContextKind(parsed.data.contextKind) as AgentContextKind;
  let thread = parsed.data.threadId ? await getAgentThread(user.id, parsed.data.threadId) : null;
  if (!thread) {
    thread = await createAgentThread({
      userId: user.id,
      title: lastUser.content.replace(/\s+/g, " ").trim().slice(0, 64),
      contextKind,
      contextId: parsed.data.contextId,
    });
  }
  await appendAgentMessage({ userId: user.id, threadId: thread.id, role: "user", content: lastUser.content });
  try {
    const provider = await resolveAgentProvider(session.user.id);
    if (!provider) return NextResponse.json({ error: "no_provider", message: "Add a model provider to start chatting.", threadId: thread.id }, { status: 409 });
    const stored = await getAgentThread(user.id, thread.id);
    const history = (stored?.messages ?? []).filter((message) => message.content.trim()).map((message) => ({ role: message.role, content: message.content }));
    const encoder = new TextEncoder();
    let text = "";
    const tools: { label: string }[] = [];
    let error = "";
    const stream = new ReadableStream({
      async start(controller) {
        const emit = (event: "delta" | "tool" | "error" | "done" | "thread", data: unknown) => {
          const payload = data as { text?: string; label?: string; message?: string };
          if (event === "delta" && payload.text) text += payload.text;
          if (event === "tool" && payload.label) tools.push({ label: payload.label });
          if (event === "error" && payload.message) error = payload.message;
          try {
            controller.enqueue(encoder.encode(sse(event, data)));
          } catch {
            // The client closed the stream.
          }
        };
        emit("thread", { id: thread.id });
        try {
          await streamAgentChat({
            user,
            provider,
            messages: history,
            signal: request.signal,
            context: contextKind && parsed.data.contextId ? { kind: contextKind, id: parsed.data.contextId } : thread.contextKind && thread.contextId ? { kind: thread.contextKind, id: thread.contextId } : null,
            threadId: thread.id,
            emit,
          });
        } catch {
          if (!request.signal.aborted) {
            error = error || "The agent stopped unexpectedly.";
            emit("error", { code: "provider", message: error });
          }
        } finally {
          if (!request.signal.aborted) {
            await appendAgentMessage({ userId: user.id, threadId: thread.id, role: "assistant", content: text, tools, error }).catch(() => undefined);
          }
          try {
            controller.close();
          } catch {
            // Already closed.
          }
        }
      },
    });
    return new Response(stream, {
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "x-accel-buffering": "no",
      },
    });
  } catch (error) {
    if (error instanceof AgentConfigError) return NextResponse.json({ error: error.code, message: error.message, threadId: thread.id }, { status: error.code === "bad_key" ? 409 : 400 });
    return NextResponse.json({ error: "provider", message: "The agent could not start.", threadId: thread.id }, { status: 500 });
  }
}
