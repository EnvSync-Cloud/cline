import { getSession } from "@/lib/auth";
import { getPubSub, workspaceChannel } from "@cline/cache";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  if (!process.env.REDIS_URL) return new Response("Redis subscribe unavailable", { status: 503 });
  const encoder = new TextEncoder();
  let unsubscribe: (() => Promise<void> | void) | null = null;
  let beat: ReturnType<typeof setInterval> | null = null;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // The browser closed the stream.
        }
      };
      send(": ok\n\n");
      beat = setInterval(() => send(": ping\n\n"), 25000);
      const pubsub = await getPubSub();
      unsubscribe = await pubsub.subscribe(workspaceChannel(), (message) => {
        send(`data: ${message}\n\n`);
      });
    },
    async cancel() {
      if (beat) clearInterval(beat);
      await unsubscribe?.();
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
