export type CacheClient = {
  available: boolean;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
};

const unavailable: CacheClient = {
  available: false,
  async get() {
    return null;
  },
  async set() {},
  async del() {},
};

/**
 * Phase 1 returns a no-op cache so reads fall through to Postgres.
 * Phase 2 swaps in Upstash when UPSTASH_REDIS_REST_URL is configured and
 * keeps this same fallback when Redis is down.
 */
export async function getRedis(): Promise<CacheClient> {
  return unavailable;
}
