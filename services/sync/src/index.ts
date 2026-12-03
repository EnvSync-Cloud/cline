import { getEnv, authSecret } from "@cline/config";
import { effectiveDocRole, findUserById, getDocById, loadYjsSnapshot, migrate, saveYjsSnapshot } from "@cline/db";
import { extractPlainText, parseDocChannelName, verifyWsToken } from "@cline/helpers";
import { Database } from "@hocuspocus/extension-database";
import { Redis as PresenceRedis } from "@hocuspocus/extension-redis";
import { Server, type Extension } from "@hocuspocus/server";
import { installAgentHooks, installInboxSync, isAmqpEnabled, startWebhookWorker } from "@cline/integrations";
import { Redis as IORedis } from "ioredis";

installInboxSync();
installAgentHooks();

const env = getEnv();

await migrate();

async function presenceExtension(): Promise<Extension | null> {
  if (!env.REDIS_URL) return null;
  const client = new IORedis(env.REDIS_URL, {
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    lazyConnect: true,
    enableOfflineQueue: false,
  });
  client.on("error", () => undefined);
  try {
    await client.connect();
    await client.ping();
    client.disconnect();
    // Pass a standard ioredis client without lazyConnect/enableOfflineQueue:false
    // so @hocuspocus/extension-redis duplicates connect immediately instead of throwing on publish.
    const redis = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });
    redis.on("error", (err) => console.error("[sync] redis error:", err.message));
    return new PresenceRedis({ redis, identifier: "cline-sync" });
  } catch (error) {
    console.error("[sync] redis presence disabled:", error instanceof Error ? error.message : error);
    client.disconnect();
    return null;
  }
}

const presence = await presenceExtension();

const server = new Server({
  port: env.SYNC_PORT,
  address: "0.0.0.0",
  quiet: env.NODE_ENV === "production",
  async onAuthenticate({ token, documentName, connectionConfig }) {
    const claims = verifyWsToken(token, authSecret(env));
    if (!claims) throw new Error("Unauthorized");
    const account = await findUserById(claims.sub);
    if (!account || account.status !== "active") throw new Error("Forbidden");
    const docId = parseDocChannelName(documentName);
    if (!docId) throw new Error("Unknown document");
    const doc = await getDocById(docId);
    if (!doc) throw new Error("Document not found");
    const role = await effectiveDocRole(docId, claims.sub);
    if (!role) throw new Error("Forbidden");
    connectionConfig.readOnly = role === "viewer" || role === "commenter";
    return { userId: claims.sub, docId, role };
  },
  extensions: [
    ...(presence ? [presence] : []),
    new Database({
      fetch: async ({ documentName }) => {
        const docId = parseDocChannelName(documentName);
        if (!docId) return null;
        return loadYjsSnapshot(docId);
      },
      store: async ({ documentName, state }) => {
        const docId = parseDocChannelName(documentName);
        if (!docId) return;
        const bytes = new Uint8Array(state);
        await saveYjsSnapshot(docId, bytes, extractPlainText(bytes));
      },
    }),
  ],
});

await server.listen(env.SYNC_PORT, () => {
  console.error(`[sync] Hocuspocus listening on :${env.SYNC_PORT}`);
});

let stopping = false;
let worker: { stop: () => Promise<void> } | null = null;

function bootWebhookWorker(): void {
  if (!isAmqpEnabled()) return;
  void (async () => {
    while (!stopping) {
      try {
        worker = await startWebhookWorker();
        console.error("[sync] webhook worker started");
        return;
      } catch (error) {
        console.error("[sync] webhook worker unavailable:", error instanceof Error ? error.message : error);
        await new Promise((resolve) => setTimeout(resolve, 5_000));
      }
    }
  })();
}

bootWebhookWorker();

function shutdown(signal: string): void {
  if (stopping) return;
  stopping = true;
  console.error(`[sync] ${signal} — shutting down`);
  const hard = setTimeout(() => process.exit(0), 10_000);
  hard.unref();
  void (async () => {
    try {
      if (worker) await worker.stop();
      await server.destroy();
    } catch (error) {
      console.error("[sync] shutdown error:", error instanceof Error ? error.message : error);
    } finally {
      clearTimeout(hard);
      process.exit(0);
    }
  })();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
