import assert from "node:assert/strict";
import test from "node:test";
import { OAuthFlowError } from "@cline/db";
import type { CimdDocument } from "@cline/helpers";
import { ensureCimdClient, refreshCimdClientForToken, type CimdDeps } from "./cimd";

const CLIENT_ID = "https://example.com/oauth/client.json";

function doc(): CimdDocument {
  return {
    clientId: CLIENT_ID,
    clientName: "Example",
    redirectUris: ["http://127.0.0.1:8787/callback"],
    scopes: ["read", "write"],
    clientUri: "",
  };
}

function deps(partial: Partial<CimdDeps> & Pick<CimdDeps, "find">): CimdDeps & { fetches: number; upserts: number } {
  const state = { fetches: 0, upserts: 0 };
  const client: CimdDeps & { fetches: number; upserts: number } = {
    enabled: partial.enabled ?? (() => true),
    find: partial.find,
    cacheGet: partial.cacheGet ?? (async () => null),
    cacheSet: partial.cacheSet ?? (async () => undefined),
    rateLimit: partial.rateLimit ?? (async () => undefined),
    async upsert(document) {
      state.upserts += 1;
      await partial.upsert?.(document);
    },
    async fetch(clientId) {
      state.fetches += 1;
      if (partial.fetch) return partial.fetch(clientId);
      return { document: doc(), ttlSeconds: 60 };
    },
    get fetches() {
      return state.fetches;
    },
    get upserts() {
      return state.upserts;
    },
  };
  return client;
}

test("flag off does not look up or fetch a URL client", async () => {
  let found = 0;
  const client = deps({
    enabled: () => false,
    async find() {
      found += 1;
      return null;
    },
  });
  await ensureCimdClient(CLIENT_ID, "user-1", client);
  await refreshCimdClientForToken(CLIENT_ID, client);
  assert.equal(found, 0);
  assert.equal(client.fetches, 0);
});

test("authorize fetches once and a disabled row is not overwritten", async () => {
  const client = deps({ async find() { return null; } });
  await ensureCimdClient(CLIENT_ID, "user-1", client);
  assert.equal(client.fetches, 1);
  assert.equal(client.upserts, 1);

  const disabled = deps({
    async find() {
      return { enabled: false, tokenEndpointAuthMethod: "none" };
    },
  });
  await ensureCimdClient(CLIENT_ID, "user-1", disabled);
  assert.equal(disabled.fetches, 0);
  assert.equal(disabled.upserts, 0);
});

test("token refresh does not fetch a URL with no row", async () => {
  const missing = deps({ async find() { return null; } });
  await refreshCimdClientForToken(CLIENT_ID, missing);
  assert.equal(missing.fetches, 0);

  const fresh = deps({
    async find() {
      return { enabled: true, tokenEndpointAuthMethod: "none" };
    },
    async cacheGet() {
      return doc();
    },
  });
  await refreshCimdClientForToken(CLIENT_ID, fresh);
  assert.equal(fresh.fetches, 0);
  assert.equal(fresh.upserts, 0);
});

test("a stale token refresh refetches and a failed refetch fails the grant", async () => {
  const stale = deps({
    async find() {
      return { enabled: true, tokenEndpointAuthMethod: "none" };
    },
  });
  await refreshCimdClientForToken(CLIENT_ID, stale);
  assert.equal(stale.fetches, 1);
  assert.equal(stale.upserts, 1);

  const broken = deps({
    async find() {
      return { enabled: true, tokenEndpointAuthMethod: "none" };
    },
    async fetch() {
      throw new Error("Client metadata document redirected.");
    },
  });
  await assert.rejects(() => refreshCimdClientForToken(CLIENT_ID, broken), (error: unknown) => error instanceof OAuthFlowError && error.oauthError === "invalid_grant");
});
