export type PubSubClient = {
  available: boolean;
  publish(channel: string, message: string): Promise<void>;
  subscribe(channel: string, onMessage: (message: string) => void): Promise<() => void>;
};

const unavailable: PubSubClient = {
  available: false,
  async publish() {},
  async subscribe() {
    return () => {};
  },
};

/** Presence and cache invalidation only. Never Redis Streams. No-op until Phase 2 wires Upstash. */
export async function getPubSub(): Promise<PubSubClient> {
  return unavailable;
}
