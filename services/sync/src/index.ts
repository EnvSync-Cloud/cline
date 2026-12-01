import { getEnv, authSecret } from "@cline/config";
import { getDocById, loadYjsSnapshot, migrate, saveYjsSnapshot } from "@cline/db";
import { extractPlainText, parseDocChannelName, verifyWsToken } from "@cline/helpers";
import { Database } from "@hocuspocus/extension-database";
import { Server } from "@hocuspocus/server";

const env = getEnv();

await migrate();

const server = new Server({
  port: env.SYNC_PORT,
  address: "0.0.0.0",
  quiet: env.NODE_ENV === "production",
  async onAuthenticate({ token, documentName, connectionConfig }) {
    const claims = verifyWsToken(token, authSecret(env));
    if (!claims) throw new Error("Unauthorized");
    const docId = parseDocChannelName(documentName);
    if (!docId) throw new Error("Unknown document");
    const doc = await getDocById(docId);
    if (!doc) throw new Error("Document not found");
    connectionConfig.readOnly = false;
    return { userId: claims.sub, docId };
  },
  extensions: [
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
