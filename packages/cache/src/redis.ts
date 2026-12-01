// TODO: Upstash Redis REST client + graceful degradation wrapper when Redis is unavailable.
// - Cache extracted doc text and search results only (no Redis Streams).
// - If Redis is down, cache misses fall back to Postgres; core reads/writes and
//   editing must not hard-fail.
// Left for local Grok CLI TeachX. Do not wire Upstash here.

export type RedisClientStub = null;

export async function getRedis(): Promise<RedisClientStub> {
  // TODO: initialize an Upstash Redis REST client, or return a no-op wrapper on failure.
  return null;
}
