import { Redis as UpstashRedis } from "@upstash/redis";
import { getTcpRedis, tcpRedisUrl } from "./tcp.js";

export type PubSubClient = {
  available: boolean;
  publish(channel: string, message: string): Promise<void>;
  subscribe(channel: string, onMessage: (message: string) => void): Promise<() => void>;
};

let upstash: UpstashRedis | null | undefined;

function restClient(): UpstashRedis | null {
  if (upstash !== undefined) return upstash;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    upstash = null;
    return null;
  }
  try {
    upstash = new UpstashRedis({ url, token });
    return upstash;
  } catch {
    upstash = null;
    return null;
  }
}

/**
 * Cache invalidation Pub/Sub. Upstash REST when configured, otherwise the
 * TCP Redis from REDIS_URL (Compose). Presence across sync processes uses
 * the Hocuspocus Redis extension on that same URL. Streams are not used.
 */
export async function getPubSub(): Promise<PubSubClient> {
  const rest = restClient();
  if (rest) {
    return {
      available: true,
      async publish(channel, message) {
        try {
          await rest.publish(channel, message);
        } catch {
          // Fan-out is best effort.
        }
      },
      subscribe: subscribeTcp,
    };
  }

  if (!tcpRedisUrl()) {
    return {
      available: false,
      async publish() {},
      async subscribe() {
        return () => undefined;
      },
    };
  }

  return {
    available: true,
    async publish(channel, message) {
      try {
        const tcp = await getTcpRedis();
        if (!tcp) return;
        await tcp.publish(channel, message);
      } catch {
        // Fan-out is best effort.
      }
    },
    subscribe: subscribeTcp,
  };
}

async function subscribeTcp(channel: string, onMessage: (message: string) => void): Promise<() => void> {
  if (!tcpRedisUrl()) return () => undefined;
  const tcp = await getTcpRedis();
  if (!tcp) return () => undefined;
  const subscriber = tcp.duplicate();
  subscriber.on("error", () => undefined);
  try {
    await subscriber.connect();
    await subscriber.subscribe(channel);
    subscriber.on("message", (incoming, message) => {
      if (incoming === channel) onMessage(message);
    });
    return async () => {
      await subscriber.quit().catch(() => undefined);
    };
  } catch {
    subscriber.disconnect();
    return () => undefined;
  }
}
