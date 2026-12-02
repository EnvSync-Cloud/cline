import { Redis } from "ioredis";

let commands: Redis | null = null;
let connecting: Promise<Redis | null> | null = null;

export function tcpRedisUrl(): string {
  return process.env.REDIS_URL?.trim() ?? "";
}

/** Shared command connection for the Compose/TCP Redis. Null when unset or unreachable. */
export async function getTcpRedis(): Promise<Redis | null> {
  const url = tcpRedisUrl();
  if (!url) return null;
  if (commands && commands.status !== "end") return commands;
  if (!connecting) {
    connecting = open(url).finally(() => {
      connecting = null;
    });
  }
  return connecting;
}

async function open(url: string): Promise<Redis | null> {
  const client = new Redis(url, {
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    enableOfflineQueue: false,
    lazyConnect: true,
  });
  client.on("error", () => undefined);
  try {
    await client.connect();
    commands = client;
    return client;
  } catch {
    client.disconnect();
    commands = null;
    return null;
  }
}
