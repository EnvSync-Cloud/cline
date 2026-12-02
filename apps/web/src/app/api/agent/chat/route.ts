import { streamAgentChat } from "@/lib/agent/chat";
import { AgentConfigError, resolveAgentProvider } from "@/lib/agent/provider";
import { getSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const schema = z.object({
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
  try {
    const provider = await resolveAgentProvider(session.user.id);
    if (!provider) return NextResponse.json({ error: "no_provider", message: "Add a model provider to start chatting." }, { status: 409 });
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const emit = (event: "delta" | "tool" | "error" | "done", data: unknown) => {
          try {
            controller.enqueue(encoder.encode(sse(event, data)));
          } catch {
            // The client closed the stream.
          }
        };
        try {
          await streamAgentChat({
            user: { id: session.user.id, role: session.user.role, name: session.user.name, email: session.user.email },
            provider,
            messages: parsed.data.messages,
            signal: request.signal,
            emit,
          });
        } catch {
          if (!request.signal.aborted) emit("error", { code: "provider", message: "The agent stopped unexpectedly." });
        } finally {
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
    if (error instanceof AgentConfigError) return NextResponse.json({ error: error.code, message: error.message }, { status: error.code === "bad_key" ? 409 : 400 });
    return NextResponse.json({ error: "provider", message: "The agent could not start." }, { status: 500 });
  }
}
