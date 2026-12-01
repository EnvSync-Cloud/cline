import { Redis } from "@upstash/redis";

export type PubSubClient = {
  available: boolean;
  publish(channel: string, message: string): Promise<void>;
  subscribe(channel: string, onMessage: (message: string) => void): Promise<() => void>;
};

let publisher: Redis | null | undefined;

function rest(): Redis | null {
  if (publisher !== undefined) return publisher;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    publisher = null;
    return null;
  }
  try {
    publisher = new Redis({ url, token });
    return publisher;
  } catch {
    publisher = null;
    return null;
  }
}

/**
 * Cache-invalidation fan-out over Upstash REST Pub/Sub.
 * Hocuspocus presence uses the sync service's Redis extension (REDIS_URL) so this
 * package does not open a TCP connection. Subscribe is a no-op without a REST
 * subscription channel; publish failures are swallowed. Redis Streams are not used.
 */
export async function getPubSub(): Promise<PubSubClient> {
  const connection = rest();
  return {
    available: Boolean(connection),
    async publish(channel, message) {
      if (!connection) return;
      try {
        await connection.publish(channel, message);
      } catch {
        // Fan-out is best effort.
      }
    },
    async subscribe() {
      return () => undefined;
    },
  };
}
