import { API_RATE_LIMIT, API_RATE_WINDOW_SECONDS } from "@cline/config";

export type RateLimitStore = {
  available: boolean;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
};

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfter: number;
};

const memory = new Map<string, { count: number; resetAt: number }>();

function prune(now: number) {
  if (memory.size < 2000) return;
  for (const [key, bucket] of memory) {
    if (bucket.resetAt <= now) memory.delete(key);
  }
}

/**
 * E2E_RELAX_RATE_LIMIT=1|true|on|yes skips the window. The Playwright E2E job is what sets it.
 * Bracket access stays a runtime read after the Next server bundle is built.
 */
function e2eRateLimitRelaxed(): boolean {
  const value = (process.env["E2E_RELAX_RATE_LIMIT"] ?? "").trim().toLowerCase();
  return value === "1" || value === "true" || value === "on" || value === "yes";
}

/**
 * Fixed window. Redis is used when `store.available` is true.
 * The get-then-set window can overshoot by a few concurrent requests; the in-memory map is the fallback.
 */
export async function takeRateLimit(input: { key: string; limit?: number; windowSeconds?: number; store?: RateLimitStore | null }): Promise<RateLimitResult> {
  const limit = input.limit ?? API_RATE_LIMIT;
  const windowSeconds = input.windowSeconds ?? API_RATE_WINDOW_SECONDS;
  if (e2eRateLimitRelaxed()) return { allowed: true, limit, remaining: limit, retryAfter: 0 };
  const now = Date.now();
  const store = input.store?.available ? input.store : null;
  if (store) {
    const slot = Math.floor(now / (windowSeconds * 1000));
    const redisKey = `rl:${input.key}:${slot}`;
    const raw = Number((await store.get(redisKey)) ?? "0");
    const count = Number.isFinite(raw) ? raw : 0;
    if (count >= limit) {
      const retryAfter = windowSeconds - Math.floor((now / 1000) % windowSeconds);
      return { allowed: false, limit, remaining: 0, retryAfter: Math.max(retryAfter, 1) };
    }
    await store.set(redisKey, String(count + 1), windowSeconds);
    return { allowed: true, limit, remaining: Math.max(limit - count - 1, 0), retryAfter: 0 };
  }
  prune(now);
  const bucket = memory.get(input.key);
  if (!bucket || bucket.resetAt <= now) {
    memory.set(input.key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return { allowed: true, limit, remaining: Math.max(limit - 1, 0), retryAfter: 0 };
  }
  if (bucket.count >= limit) {
    return { allowed: false, limit, remaining: 0, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  bucket.count += 1;
  return { allowed: true, limit, remaining: Math.max(limit - bucket.count, 0), retryAfter: 0 };
}