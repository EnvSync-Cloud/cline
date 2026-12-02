import { getSession } from "@/lib/auth";
import { getPubSub, inboxChannel } from "@cline/cache";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  if (!process.env.REDIS_URL) return new Response("Redis subscribe unavailable", { status: 503 });
  const encoder = new TextEncoder();
  let unsubscribe: (() => Promise<void> | void) | null = null;
  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(encoder.encode(": ok\n\n"));
      const pubsub = await getPubSub();
      unsubscribe = await pubsub.subscribe(inboxChannel(session.user.id), () => {
        try {
          controller.enqueue(encoder.encode("data: ping\n\n"));
        } catch {
          // The client closed the stream.
        }
      });
    },
    async cancel() {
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
