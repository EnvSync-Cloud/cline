// Shared Redis work lives in `@cline/cache` (`packages/cache`).
// TODO: switch this module to `export { getRedis, getPubSub, docTextKey, searchResultKey } from "@cline/cache"`
// once TeachX implements that package and the workspace dependency is wired.
// Do not add a second Upstash implementation here.
//
// See:
// - `@cline/cache` `src/redis.ts` — Upstash Redis REST client + graceful degradation
// - `@cline/cache` `src/pubsub.ts` — Hocuspocus presence & lightweight event fan-out
// - `@cline/cache` `src/keys.ts` — extracted doc text & search result cache keys
//
// Left for local Grok CLI TeachX. Do not wire Upstash here.

export type RedisClientStub = null;

export async function getRedis(): Promise<RedisClientStub> {
  // TODO: delegate to `@cline/cache`.
  return null;
}
