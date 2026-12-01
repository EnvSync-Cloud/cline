import { Redis } from "@upstash/redis";

export type CacheClient = {
  available: boolean;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
};

let client: Redis | null | undefined;

function redis(): Redis | null {
  if (client !== undefined) return client;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    client = null;
    return null;
  }
  try {
    client = new Redis({ url, token });
    return client;
  } catch {
    client = null;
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

/** Cache only. Misses and outages return null so callers fall back to Postgres. */
export async function getRedis(): Promise<CacheClient> {
  const connection = redis();
  if (!connection) return unavailable;
  return {
    available: true,
    async get(key) {
      try {
        const value = await connection.get<string>(key);
        if (value == null) return null;
        return typeof value === "string" ? value : JSON.stringify(value);
      } catch {
        return null;
      }
    },
    async set(key, value, ttlSeconds) {
      try {
        if (ttlSeconds) await connection.set(key, value, { ex: ttlSeconds });
        else await connection.set(key, value);
      } catch {
        // Cache writes never fail the caller.
      }
    },
    async del(key) {
      try {
        await connection.del(key);
      } catch {
        // Cache deletes never fail the caller.
      }
    },
  };
}
