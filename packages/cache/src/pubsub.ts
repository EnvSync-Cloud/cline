// TODO: Redis Pub/Sub for Hocuspocus presence & lightweight event fan-out.
// - Presence and cache-invalidation signals only. Do not use Redis Streams.
// - Degrade gracefully if Redis is unavailable (presence may be empty; sync
//   and persistence must keep working).
// Left for local Grok CLI TeachX. Do not wire Pub/Sub here.

export type PubSubClientStub = null;

export async function getPubSub(): Promise<PubSubClientStub> {
  // TODO: subscribe/publish on Upstash Redis Pub/Sub, or no-op when Redis is down.
  return null;
}
