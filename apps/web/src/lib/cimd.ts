import { getRedis } from "@cline/cache";
import { cimdEnabled } from "@cline/config";
import { OAuthFlowError, findOAuthAppByClientId, upsertCimdOAuthApp } from "@cline/db";
import { canonicalCimdClientId, hashToken, parseCimdDocument, takeRateLimit, type CimdDocument } from "@cline/helpers";
import { fetchCimdDocument } from "./cimd-fetch";

const CACHE_PREFIX = "oauth:cimd:";

export type CimdClientRow = { enabled: boolean; tokenEndpointAuthMethod: string };

export type CimdDeps = {
  enabled(): boolean;
  find(clientId: string): Promise<CimdClientRow | null>;
  upsert(document: CimdDocument): Promise<void>;
  fetch(clientId: string): Promise<{ document: CimdDocument; ttlSeconds: number }>;
  cacheGet(clientId: string): Promise<CimdDocument | null>;
  cacheSet(clientId: string, document: CimdDocument, ttlSeconds: number): Promise<void>;
  rateLimit(userId: string | null, host: string): Promise<void>;
};

function documentFromCache(clientId: string, raw: string): CimdDocument | null {
  try {
    const parsed = JSON.parse(raw) as Partial<CimdDocument>;
    if (parsed.clientId !== clientId || typeof parsed.clientName !== "string" || !Array.isArray(parsed.redirectUris) || !Array.isArray(parsed.scopes) || parsed.scopes.length === 0) {
      return null;
    }
    return parseCimdDocument(
      {
        client_id: clientId,
        client_name: parsed.clientName,
        redirect_uris: parsed.redirectUris,
        scope: parsed.scopes.join(" "),
        ...(parsed.clientUri ? { client_uri: parsed.clientUri } : {}),
        token_endpoint_auth_method: "none",
      },
      clientId,
    );
  } catch {
    return null;
  }
}

function liveCimdDeps(): CimdDeps {
  return {
    enabled: cimdEnabled,
    async find(clientId) {
      const app = await findOAuthAppByClientId(clientId);
      if (!app) return null;
      return { enabled: app.enabled, tokenEndpointAuthMethod: app.tokenEndpointAuthMethod };
    },
    async upsert(document) {
      await upsertCimdOAuthApp({
        clientId: document.clientId,
        name: document.clientName,
        developerUrl: document.clientUri,
        redirectUris: document.redirectUris,
        scopes: document.scopes,
      });
    },
    fetch: fetchCimdDocument,
    async cacheGet(clientId) {
      try {
        const redis = await getRedis();
        const raw = await redis.get(`${CACHE_PREFIX}${hashToken(clientId)}`);
        if (!raw) return null;
        return documentFromCache(clientId, raw);
      } catch {
        return null;
      }
    },
    async cacheSet(clientId, document, ttlSeconds) {
      if (ttlSeconds <= 0) return;
      try {
        const redis = await getRedis();
        await redis.set(`${CACHE_PREFIX}${hashToken(clientId)}`, JSON.stringify(document), ttlSeconds);
      } catch {
        // Redis is only a cache. The next request fetches again.
      }
    },
    async rateLimit(userId, host) {
      let store: Awaited<ReturnType<typeof getRedis>> | null = null;
      try {
        store = await getRedis();
      } catch {
        store = null;
      }
      if (userId) {
        const user = await takeRateLimit({ key: `cimd:user:${userId}`, limit: 20, windowSeconds: 600, store });
        if (!user.allowed) throw new OAuthFlowError("temporarily_unavailable", "Client metadata is temporarily unavailable.", false, 429);
      }
      const hostLimit = await takeRateLimit({ key: `cimd:host:${host}`, limit: 30, windowSeconds: 600, store });
      if (!hostLimit.allowed) throw new OAuthFlowError("temporarily_unavailable", "Client metadata is temporarily unavailable.", false, 429);
    },
  };
}

function failMetadata(error: unknown, oauthError: "invalid_client" | "invalid_grant"): never {
  if (error instanceof OAuthFlowError) throw error;
  const message = error instanceof Error ? error.message : "Client metadata document was rejected.";
  throw new OAuthFlowError(oauthError, message.slice(0, 180), false, 400);
}

/**
 * After a signed-in authorize request: cache or fetch the document and upsert `oauth_apps`.
 * A disabled row and a confidential row are left alone. Flag off does no I/O.
 */
export async function ensureCimdClient(clientId: string, userId: string, deps: CimdDeps = liveCimdDeps()): Promise<void> {
  if (!deps.enabled()) return;
  const canonical = canonicalCimdClientId(clientId);
  if (!canonical) return;
  const row = await deps.find(canonical);
  if (row && (!row.enabled || row.tokenEndpointAuthMethod !== "none")) return;
  let document: CimdDocument;
  try {
    const cached = await deps.cacheGet(canonical);
    if (cached) document = cached;
    else {
      await deps.rateLimit(userId, new URL(canonical).hostname);
      const fetched = await deps.fetch(canonical);
      await deps.cacheSet(canonical, fetched.document, fetched.ttlSeconds);
      document = fetched.document;
    }
  } catch (error) {
    failMetadata(error, "invalid_client");
  }
  await deps.upsert(document);
}

/**
 * Token endpoint. Fetches only when a public row already exists and the cache is stale.
 * A missing row is not fetched.
 */
export async function refreshCimdClientForToken(clientId: string, deps: CimdDeps = liveCimdDeps()): Promise<void> {
  if (!deps.enabled()) return;
  const canonical = canonicalCimdClientId(clientId);
  if (!canonical) return;
  const row = await deps.find(canonical);
  if (!row || !row.enabled || row.tokenEndpointAuthMethod !== "none") return;
  if (await deps.cacheGet(canonical)) return;
  try {
    await deps.rateLimit(null, new URL(canonical).hostname);
    const fetched = await deps.fetch(canonical);
    await deps.cacheSet(canonical, fetched.document, fetched.ttlSeconds);
    await deps.upsert(fetched.document);
  } catch (error) {
    failMetadata(error, "invalid_grant");
  }
}
