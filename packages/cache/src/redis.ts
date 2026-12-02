import { Redis as UpstashRedis } from "@upstash/redis";
import { getTcpRedis, tcpRedisUrl } from "./tcp.js";

export type CacheClient = {
  available: boolean;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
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

const unavailable: CacheClient = {
  available: false,
  async get() {
    return null;
  },
  async set() {},
  async del() {},
};

/**
 * Cache only. Upstash REST is used when configured. Otherwise REDIS_URL
 * (the Compose Redis, or any TCP Redis) is used. Failures return a miss.
 */
export async function getRedis(): Promise<CacheClient> {
  const rest = restClient();
  if (rest) {
    return {
      available: true,
      async get(key) {
        try {
          const value = await rest.get<string>(key);
          if (value == null) return null;
          return typeof value === "string" ? value : JSON.stringify(value);
        } catch {
          return null;
        }
      },
      async set(key, value, ttlSeconds) {
        try {
          if (ttlSeconds) await rest.set(key, value, { ex: ttlSeconds });
          else await rest.set(key, value);
        } catch {
          // Cache writes never fail the caller.
        }
      },
      async del(key) {
        try {
          await rest.del(key);
        } catch {
          // Cache deletes never fail the caller.
        }
      },
    };
  }

  if (!tcpRedisUrl()) return unavailable;
  const tcp = await getTcpRedis();
  if (!tcp) return unavailable;
  return {
    available: true,
    async get(key) {
      try {
        return await tcp.get(key);
      } catch {
        return null;
      }
    },
    async set(key, value, ttlSeconds) {
      try {
        if (ttlSeconds) await tcp.set(key, value, "EX", ttlSeconds);
        else await tcp.set(key, value);
      } catch {
        // Cache writes never fail the caller.
      }
    },
    async del(key) {
      try {
        await tcp.del(key);
      } catch {
        // Cache deletes never fail the caller.
      }
    },
  };
}
