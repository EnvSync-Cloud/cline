import assert from "node:assert/strict";
import test from "node:test";
import { API_RATE_LIMIT, API_RATE_WINDOW_SECONDS } from "@cline/config";
import { takeRateLimit, type RateLimitStore } from "./rate-limit.js";

function countingStore(count: string): RateLimitStore & { gets: number; sets: number } {
  return {
    available: true,
    gets: 0,
    sets: 0,
    async get() {
      this.gets += 1;
      return count;
    },
    async set() {
      this.sets += 1;
    },
  };
}

async function withRelax(value: string | undefined, run: () => Promise<void>) {
  const previous = process.env.E2E_RELAX_RATE_LIMIT;
  if (value === undefined) delete process.env.E2E_RELAX_RATE_LIMIT;
  else process.env.E2E_RELAX_RATE_LIMIT = value;
  try {
    await run();
  } finally {
    if (previous === undefined) delete process.env.E2E_RELAX_RATE_LIMIT;
    else process.env.E2E_RELAX_RATE_LIMIT = previous;
  }
}

test("takeRateLimit keeps the production window unless E2E_RELAX_RATE_LIMIT is set", async () => {
  assert.equal(API_RATE_LIMIT, 120);
  assert.equal(API_RATE_WINDOW_SECONDS, 60);

  await withRelax(undefined, async () => {
    const key = `unit-off-${Date.now()}-${Math.random()}`;
    const first = await takeRateLimit({ key, limit: 1, windowSeconds: 60 });
    const second = await takeRateLimit({ key, limit: 1, windowSeconds: 60 });
    assert.equal(first.allowed, true);
    assert.equal(first.remaining, 0);
    assert.equal(second.allowed, false);
    assert.equal(second.remaining, 0);
    assert.ok(second.retryAfter >= 1);

    const store = countingStore("120");
    const denied = await takeRateLimit({ key: `${key}-redis`, limit: 120, windowSeconds: 60, store });
    assert.equal(denied.allowed, false);
    assert.equal(store.gets, 1);
    assert.equal(store.sets, 0);
  });

  for (const value of ["0", "false", ""]) {
    await withRelax(value, async () => {
      const store = countingStore("5");
      const denied = await takeRateLimit({ key: `unit-still-on-${value}`, limit: 5, windowSeconds: 60, store });
      assert.equal(denied.allowed, false);
      assert.equal(store.gets, 1);
      assert.equal(store.sets, 0);
    });
  }

  for (const value of ["1", "true", "on", "yes"]) {
    await withRelax(value, async () => {
      const store = countingStore("999");
      const allowed = await takeRateLimit({ key: `unit-relaxed-${value}`, limit: 1, windowSeconds: 60, store });
      assert.deepEqual(allowed, { allowed: true, limit: 1, remaining: 1, retryAfter: 0 });
      assert.equal(store.gets, 0);
      assert.equal(store.sets, 0);
      const defaults = await takeRateLimit({ key: `unit-relaxed-default-${value}`, store });
      assert.equal(defaults.allowed, true);
      assert.equal(defaults.limit, API_RATE_LIMIT);
      assert.equal(defaults.remaining, API_RATE_LIMIT);
    });
  }
});
