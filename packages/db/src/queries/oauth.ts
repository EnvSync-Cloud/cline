import { randomBytes } from "node:crypto";
import { getRedis } from "@cline/cache";
import {
  OAUTH_ACCESS_TTL_SECONDS,
  OAUTH_CODE_TTL_SECONDS,
  OAUTH_DCR_SCOPE,
  OAUTH_M2M_SCOPE,
  OAUTH_M2M_TTL_SECONDS,
  OAUTH_REFRESH_TTL_SECONDS,
  OAUTH_SCOPES,
  OAUTH_TOKEN_SCOPES,
  type OAuthScope,
} from "@cline/config";
import {
  assertRedirectUris,
  canonicalCimdClientId,
  constantTimeEqual,
  defaultTokenScopes,
  encryptSecret,
  grantTokenScopes,
  hashToken,
  oauthClientAuthenticated,
  parseScopeParam,
  redirectUriAllowed,
  verifyPkceS256,
} from "@cline/helpers";
import { and, arrayContains, desc, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "../client.js";
import { users } from "../schema/auth.js";
import { oauthApps, oauthAuthorizations, oauthCodes, oauthTokens } from "../schema/oauth.js";

const CODE_PREFIX = "oauth:code:";
const CHALLENGE = /^[A-Za-z0-9._~-]{43,128}$/;

export class OAuthFlowError extends Error {
  constructor(
    public oauthError: string,
    message: string,
    public redirectable: boolean,
    public status = 400,
  ) {
    super(message);
  }
}

export type OAuthAppView = {
  id: string;
  name: string;
  description: string;
  logoMediaId: string | null;
  developer: string;
  developerUrl: string;
  clientId: string;
  tokenEndpointAuthMethod: string;
  redirectUris: string[];
  scopes: string[];
  webhookUrl: string | null;
  hasWebhookSecret: boolean;
  isAgent: boolean;
  agentMcpConnectorId: string | null;
  enabled: boolean;
  createdBy: string | null;
  createdAt: string;
};

export type OAuthTokenSet = {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
};

export type OAuthAccess = {
  user: { id: string; email: string; name: string | null; role: "admin" | "member"; status: "active" | "suspended" | "removed" };
  scopes: string[];
  appId: string;
  authorizationId: string;
  tokenId: string;
  actor: "user" | "app";
  isAgent: boolean;
  expiresAt: string;
};

export type AuthorizationView = {
  id: string;
  appId: string;
  appName: string;
  clientId: string;
  developer: string;
  isAgent: boolean;
  scopes: string[];
  actor: "user" | "app";
  createdAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
};

type CodeCache = {
  appId: string;
  authorizationId: string;
  redirectUri: string;
  scopes: string[];
  codeChallenge: string;
};

function mint(prefix: string): { token: string; hash: string } {
  const token = `${prefix}_${randomBytes(32).toString("base64url")}`;
  return { token, hash: hashToken(token) };
}

function secretMatches(presented: string, storedHash: string | null): boolean {
  if (!presented || !storedHash) return false;
  return constantTimeEqual(hashToken(presented), storedHash);
}

function clientAuthInput(row: ClientRow | null, secret: string, allowPublic: boolean) {
  return {
    enabled: Boolean(row?.enabled),
    method: row?.tokenEndpointAuthMethod ?? "",
    hasSecretHash: Boolean(row?.clientSecretHash),
    presentedSecret: secret,
    secretMatches: secretMatches(secret, row?.clientSecretHash ?? null),
    allowPublic,
  };
}

function cleanScopes(scopes: string[]): OAuthScope[] {
  const allowed = new Set<string>(OAUTH_SCOPES);
  const next: OAuthScope[] = [];
  for (const scope of scopes) {
    if (!allowed.has(scope) || next.includes(scope as OAuthScope)) continue;
    next.push(scope as OAuthScope);
  }
  if (next.length === 0) throw new Error("Choose at least one scope.");
  return next;
}

function assertWebhookUrl(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  const raw = value.trim();
  if (raw.length > 500) throw new Error("Webhook URL is too long.");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Webhook URL must be absolute.");
  }
  if (url.username || url.password) throw new Error("Webhook URL cannot include user info.");
  const host = url.hostname.toLowerCase();
  if (host === "169.254.169.254" || host === "metadata.google.internal" || host.endsWith(".metadata.google.internal")) {
    throw new Error("Webhook URL is not allowed.");
  }
  const local = host === "localhost" || host === "127.0.0.1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) throw new Error("Webhook URL must be https, or http on localhost.");
  return raw;
}

function toView(row: typeof oauthApps.$inferSelect): OAuthAppView {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    logoMediaId: row.logoMediaId,
    developer: row.developer,
    developerUrl: row.developerUrl,
    clientId: row.clientId,
    tokenEndpointAuthMethod: row.tokenEndpointAuthMethod,
    redirectUris: row.redirectUris ?? [],
    scopes: row.scopes ?? [],
    webhookUrl: row.webhookUrl,
    hasWebhookSecret: Boolean(row.webhookSecretEnc),
    isAgent: row.isAgent,
    agentMcpConnectorId: row.agentMcpConnectorId,
    enabled: row.enabled,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

async function cacheCode(hash: string, payload: CodeCache) {
  try {
    const redis = await getRedis();
    await redis.set(`${CODE_PREFIX}${hash}`, JSON.stringify(payload), OAUTH_CODE_TTL_SECONDS);
  } catch {
    // Postgres stores the code. Redis is only a cache.
  }
}

async function readCachedCode(hash: string): Promise<CodeCache | null> {
  try {
    const redis = await getRedis();
    const raw = await redis.get(`${CODE_PREFIX}${hash}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CodeCache>;
    if (!parsed.appId || !parsed.authorizationId || !parsed.redirectUri || !parsed.codeChallenge || !Array.isArray(parsed.scopes)) return null;
    return {
      appId: parsed.appId,
      authorizationId: parsed.authorizationId,
      redirectUri: parsed.redirectUri,
      scopes: parsed.scopes.filter((scope): scope is string => typeof scope === "string"),
      codeChallenge: parsed.codeChallenge,
    };
  } catch {
    return null;
  }
}

async function forgetCode(hash: string) {
  try {
    const redis = await getRedis();
    await redis.del(`${CODE_PREFIX}${hash}`);
  } catch {
    // The database consume flag is the single-use lock.
  }
}

export async function listOAuthApps(): Promise<OAuthAppView[]> {
  const rows = await getDb().select().from(oauthApps).orderBy(desc(oauthApps.createdAt));
  return rows.map(toView);
}

export async function getOAuthAppById(id: string): Promise<OAuthAppView | null> {
  const [row] = await getDb().select().from(oauthApps).where(eq(oauthApps.id, id)).limit(1);
  return row ? toView(row) : null;
}

export async function listAssignableAgents(): Promise<OAuthAppView[]> {
  const apps = await listOAuthApps();
  return apps.filter((app) => app.enabled && app.isAgent && app.scopes.includes("app:assignable"));
}

export async function listMentionableApps(): Promise<OAuthAppView[]> {
  const apps = await listOAuthApps();
  return apps.filter((app) => app.enabled && app.scopes.includes("app:mentionable"));
}

export async function createOAuthApp(input: {
  name: string;
  description?: string;
  developer?: string;
  developerUrl?: string;
  redirectUris: string[];
  scopes: string[];
  webhookUrl?: string | null;
  isAgent?: boolean;
  agentMcpConnectorId?: string | null;
  logoMediaId?: string | null;
  createdBy: string;
}): Promise<{ app: OAuthAppView; clientSecret: string; webhookSecret: string | null }> {
  const name = input.name.trim();
  if (!name || name.length > 80) throw new Error("App name must be 1–80 characters.");
  const redirectUris = assertRedirectUris(input.redirectUris);
  const scopes = cleanScopes(input.scopes);
  const webhookUrl = assertWebhookUrl(input.webhookUrl);
  const clientId = `cln_app_${randomBytes(12).toString("base64url")}`;
  const secret = mint("cln_sec");
  const webhook = webhookUrl ? mint("cln_whsec") : null;
  const [row] = await getDb()
    .insert(oauthApps)
    .values({
      name,
      description: input.description?.trim().slice(0, 500) ?? "",
      developer: input.developer?.trim().slice(0, 120) ?? "",
      developerUrl: input.developerUrl?.trim().slice(0, 300) ?? "",
      logoMediaId: input.logoMediaId ?? null,
      clientId,
      clientSecretHash: secret.hash,
      redirectUris,
      scopes,
      webhookUrl,
      webhookSecretEnc: webhook ? encryptSecret(webhook.token) : null,
      isAgent: Boolean(input.isAgent),
      agentMcpConnectorId: input.agentMcpConnectorId ?? null,
      createdBy: input.createdBy,
    })
    .returning();
  if (!row) throw new Error("Failed to create the application");
  return { app: toView(row), clientSecret: secret.token, webhookSecret: webhook?.token ?? null };
}

export async function updateOAuthApp(input: {
  id: string;
  name?: string;
  description?: string;
  developer?: string;
  developerUrl?: string;
  redirectUris?: string[];
  scopes?: string[];
  webhookUrl?: string | null;
  isAgent?: boolean;
  agentMcpConnectorId?: string | null;
  logoMediaId?: string | null;
  enabled?: boolean;
}): Promise<{ app: OAuthAppView; webhookSecret: string | null }> {
  const [existing] = await getDb().select().from(oauthApps).where(eq(oauthApps.id, input.id)).limit(1);
  if (!existing) throw new Error("Application not found.");
  if (existing.tokenEndpointAuthMethod === "none") throw new Error("URL clients are updated from their metadata document.");
  const patch: Partial<typeof oauthApps.$inferInsert> = { updatedAt: new Date() };
  let webhookSecret: string | null = null;
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name || name.length > 80) throw new Error("App name must be 1–80 characters.");
    patch.name = name;
  }
  if (input.description !== undefined) patch.description = input.description.trim().slice(0, 500);
  if (input.developer !== undefined) patch.developer = input.developer.trim().slice(0, 120);
  if (input.developerUrl !== undefined) patch.developerUrl = input.developerUrl.trim().slice(0, 300);
  if (input.redirectUris) patch.redirectUris = assertRedirectUris(input.redirectUris);
  if (input.scopes) patch.scopes = cleanScopes(input.scopes);
  if (input.isAgent !== undefined) patch.isAgent = input.isAgent;
  if (input.agentMcpConnectorId !== undefined) patch.agentMcpConnectorId = input.agentMcpConnectorId;
  if (input.logoMediaId !== undefined) patch.logoMediaId = input.logoMediaId;
  if (input.enabled !== undefined) patch.enabled = input.enabled;
  if (input.webhookUrl !== undefined) {
    const webhookUrl = assertWebhookUrl(input.webhookUrl);
    patch.webhookUrl = webhookUrl;
    if (!webhookUrl) patch.webhookSecretEnc = null;
    else if (!existing.webhookSecretEnc) {
      const generated = mint("cln_whsec");
      patch.webhookSecretEnc = encryptSecret(generated.token);
      webhookSecret = generated.token;
    }
  }
  const [row] = await getDb().update(oauthApps).set(patch).where(eq(oauthApps.id, input.id)).returning();
  if (!row) throw new Error("Application not found.");
  return { app: toView(row), webhookSecret };
}

export async function rotateOAuthClientSecret(id: string): Promise<{ clientSecret: string }> {
  const [existing] = await getDb().select({ method: oauthApps.tokenEndpointAuthMethod }).from(oauthApps).where(eq(oauthApps.id, id)).limit(1);
  if (!existing) throw new Error("Application not found.");
  if (existing.method === "none") throw new Error("URL clients do not have a client secret.");
  const secret = mint("cln_sec");
  const rows = await getDb().update(oauthApps).set({ clientSecretHash: secret.hash, updatedAt: new Date() }).where(eq(oauthApps.id, id)).returning({ id: oauthApps.id });
  if (!rows[0]) throw new Error("Application not found.");
  return { clientSecret: secret.token };
}

export async function rotateWebhookSecret(id: string): Promise<{ webhookSecret: string }> {
  const [existing] = await getDb().select({ webhookUrl: oauthApps.webhookUrl }).from(oauthApps).where(eq(oauthApps.id, id)).limit(1);
  if (!existing?.webhookUrl) throw new Error("Set a webhook URL first.");
  const secret = mint("cln_whsec");
  await getDb().update(oauthApps).set({ webhookSecretEnc: encryptSecret(secret.token), updatedAt: new Date() }).where(eq(oauthApps.id, id));
  return { webhookSecret: secret.token };
}

export async function setOAuthAppEnabled(id: string, enabled: boolean): Promise<OAuthAppView> {
  const [row] = await getDb().update(oauthApps).set({ enabled, updatedAt: new Date() }).where(eq(oauthApps.id, id)).returning();
  if (!row) throw new Error("Application not found.");
  if (!enabled) {
    const grants = await getDb().select({ id: oauthAuthorizations.id }).from(oauthAuthorizations).where(eq(oauthAuthorizations.appId, id));
    const ids = grants.map((grant) => grant.id);
    if (ids.length > 0) {
      for (const authorizationId of ids) {
        await getDb().update(oauthTokens).set({ revokedAt: new Date() }).where(and(eq(oauthTokens.authorizationId, authorizationId), isNull(oauthTokens.revokedAt)));
      }
    }
  }
  return toView(row);
}

type ClientRow = typeof oauthApps.$inferSelect;

async function clientById(clientId: string): Promise<ClientRow | null> {
  const [row] = await getDb().select().from(oauthApps).where(eq(oauthApps.clientId, clientId)).limit(1);
  return row ?? null;
}

function assertClient(row: ClientRow | null, secret: string): ClientRow {
  if (!row || !oauthClientAuthenticated(clientAuthInput(row, secret, false))) {
    throw new OAuthFlowError("invalid_client", "Client authentication failed.", false, 401);
  }
  return row;
}

/** Authorization-code and refresh. Public CIMD rows authenticate with an empty secret. */
function assertCodeClient(row: ClientRow | null, secret: string): ClientRow {
  if (!row || !oauthClientAuthenticated(clientAuthInput(row, secret, true))) {
    throw new OAuthFlowError("invalid_client", "Client authentication failed.", false, 401);
  }
  return row;
}

export async function findOAuthAppByClientId(clientId: string): Promise<OAuthAppView | null> {
  const row = await clientById(clientId);
  return row ? toView(row) : null;
}

/** Insert or refresh the oauth_apps row for a validated CIMD document. A disabled row is left unchanged. */
export async function upsertCimdOAuthApp(input: { clientId: string; name: string; developerUrl: string; redirectUris: string[]; scopes: string[] }): Promise<OAuthAppView> {
  const clientId = canonicalCimdClientId(input.clientId);
  if (!clientId) throw new OAuthFlowError("invalid_client", "Client metadata URL is not allowed.", false, 400);
  const redirectUris = assertRedirectUris(input.redirectUris);
  const name = input.name.trim();
  if (!name || name.length > 80) throw new OAuthFlowError("invalid_client", "client_name must be 1–80 characters.", false, 400);
  const scopes = input.scopes.filter((scope): scope is OAuthScope => (OAUTH_TOKEN_SCOPES as readonly string[]).includes(scope) && scope !== "admin");
  const storedScopes = (scopes.length > 0 ? scopes : ["read"]) as OAuthScope[];
  const developerUrl = input.developerUrl.trim().slice(0, 300);
  const developer = new URL(clientId).hostname.slice(0, 120);
  const existing = await clientById(clientId);
  if (existing) {
    if (!existing.enabled || existing.tokenEndpointAuthMethod !== "none") return toView(existing);
    const [row] = await getDb()
      .update(oauthApps)
      .set({ name, developer, developerUrl, redirectUris, scopes: storedScopes, updatedAt: new Date() })
      .where(and(eq(oauthApps.id, existing.id), eq(oauthApps.enabled, true), eq(oauthApps.tokenEndpointAuthMethod, "none")))
      .returning();
    if (row) return toView(row);
    const again = await clientById(clientId);
    if (again) return toView(again);
    throw new OAuthFlowError("invalid_client", "Client metadata could not be stored.", false, 400);
  }
  try {
    const [row] = await getDb()
      .insert(oauthApps)
      .values({
        name,
        description: "Client ID metadata document",
        developer,
        developerUrl,
        clientId,
        clientSecretHash: null,
        tokenEndpointAuthMethod: "none",
        redirectUris,
        scopes: storedScopes,
        isAgent: false,
        createdBy: null,
      })
      .returning();
    if (!row) throw new OAuthFlowError("invalid_client", "Client metadata could not be stored.", false, 400);
    return toView(row);
  } catch (error) {
    const code = (error as { code?: string; cause?: { code?: string } }).code ?? (error as { cause?: { code?: string } }).cause?.code;
    if (code !== "23505") throw error;
    const winner = await clientById(clientId);
    if (!winner) throw error;
    if (!winner.enabled || winner.tokenEndpointAuthMethod !== "none") return toView(winner);
    const [row] = await getDb()
      .update(oauthApps)
      .set({ name, developer, developerUrl, redirectUris, scopes: storedScopes, updatedAt: new Date() })
      .where(and(eq(oauthApps.id, winner.id), eq(oauthApps.enabled, true), eq(oauthApps.tokenEndpointAuthMethod, "none")))
      .returning();
    return toView(row ?? winner);
  }
}

export async function previewAuthorizationRequest(input: {
  clientId: string;
  redirectUri: string;
  scope: string;
  state: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  responseType: string;
}): Promise<{ app: OAuthAppView; scopes: string[] }> {
  const app = await clientById(input.clientId);
  if (!app) throw new OAuthFlowError("invalid_client", "Unknown client.", false, 400);
  const redirectable = redirectUriAllowed(app.redirectUris ?? [], input.redirectUri);
  if (!redirectable) throw new OAuthFlowError("invalid_request", "Redirect URI does not match.", false, 400);
  if (!app.enabled) throw new OAuthFlowError("unauthorized_client", "This application is disabled.", true, 400);
  if (input.responseType !== "code") throw new OAuthFlowError("unsupported_response_type", "Only authorization code is supported.", true, 400);
  if (!input.state || input.state.length > 512) throw new OAuthFlowError("invalid_request", "state is required.", true, 400);
  if (input.codeChallengeMethod !== "S256" || !CHALLENGE.test(input.codeChallenge)) {
    throw new OAuthFlowError("invalid_request", "PKCE S256 is required.", true, 400);
  }
  const requested = parseScopeParam(input.scope);
  const fallback = app.tokenEndpointAuthMethod === "none" ? ["read"] : defaultTokenScopes(app.isAgent, app.scopes ?? []);
  const scopes = requested.length > 0 ? requested : fallback;
  const granted = grantTokenScopes(app.isAgent, scopes, app.scopes ?? []);
  if (!granted.ok) throw new OAuthFlowError("invalid_scope", `Scope is not allowed: ${granted.scope}`, true, 400);
  return { app: toView(app), scopes: granted.scopes };
}

async function upsertGrant(app: ClientRow, userId: string, scopes: string[]): Promise<string> {
  const actor = app.isAgent ? "app" : "user";
  const [existing] = await getDb()
    .select()
    .from(oauthAuthorizations)
    .where(and(eq(oauthAuthorizations.appId, app.id), eq(oauthAuthorizations.userId, userId)))
    .limit(1);
  if (existing) {
    await getDb().update(oauthAuthorizations).set({ scopes, actor, revokedAt: null }).where(eq(oauthAuthorizations.id, existing.id));
    await getDb().update(oauthTokens).set({ revokedAt: new Date() }).where(and(eq(oauthTokens.authorizationId, existing.id), isNull(oauthTokens.revokedAt)));
    return existing.id;
  }
  try {
    const [created] = await getDb().insert(oauthAuthorizations).values({ appId: app.id, userId, scopes, actor }).returning({ id: oauthAuthorizations.id });
    if (!created) throw new OAuthFlowError("server_error", "Could not store the grant.", true, 500);
    return created.id;
  } catch (error) {
    const code = (error as { code?: string; cause?: { code?: string } }).code ?? (error as { cause?: { code?: string } }).cause?.code;
    if (code !== "23505") throw error;
    const [again] = await getDb()
      .select()
      .from(oauthAuthorizations)
      .where(and(eq(oauthAuthorizations.appId, app.id), eq(oauthAuthorizations.userId, userId)))
      .limit(1);
    if (!again) throw error;
    await getDb().update(oauthAuthorizations).set({ scopes, actor, revokedAt: null }).where(eq(oauthAuthorizations.id, again.id));
    await getDb().update(oauthTokens).set({ revokedAt: new Date() }).where(and(eq(oauthTokens.authorizationId, again.id), isNull(oauthTokens.revokedAt)));
    return again.id;
  }
}

export async function createAuthorizationCode(input: {
  clientId: string;
  userId: string;
  redirectUri: string;
  scope: string;
  state: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  responseType: string;
}): Promise<{ redirectTo: string; appId: string; scopes: string[] }> {
  const preview = await previewAuthorizationRequest(input);
  const app = await clientById(input.clientId);
  if (!app) throw new OAuthFlowError("invalid_client", "Unknown client.", false, 400);
  const authorizationId = await upsertGrant(app, input.userId, preview.scopes);
  const code = mint("cln_oac");
  const expiresAt = new Date(Date.now() + OAUTH_CODE_TTL_SECONDS * 1000);
  await getDb().insert(oauthCodes).values({
    codeHash: code.hash,
    appId: app.id,
    authorizationId,
    redirectUri: input.redirectUri,
    scopes: preview.scopes,
    codeChallenge: input.codeChallenge,
    expiresAt,
  });
  await cacheCode(code.hash, {
    appId: app.id,
    authorizationId,
    redirectUri: input.redirectUri,
    scopes: preview.scopes,
    codeChallenge: input.codeChallenge,
  });
  const url = new URL(input.redirectUri);
  url.searchParams.set("code", code.token);
  url.searchParams.set("state", input.state);
  return { redirectTo: url.toString(), appId: app.id, scopes: preview.scopes };
}

export function oauthErrorRedirect(redirectUri: string, error: string, state: string, description: string): string {
  const url = new URL(redirectUri);
  url.searchParams.set("error", error);
  if (state) url.searchParams.set("state", state);
  url.searchParams.set("error_description", description.slice(0, 180));
  return url.toString();
}

async function insertToken(authorizationId: string, scopes: string[]): Promise<OAuthTokenSet> {
  const access = mint("cln_oat");
  const refresh = mint("cln_ort");
  const now = Date.now();
  await getDb().insert(oauthTokens).values({
    authorizationId,
    accessHash: access.hash,
    refreshHash: refresh.hash,
    scopes,
    expiresAt: new Date(now + OAUTH_ACCESS_TTL_SECONDS * 1000),
    refreshExpiresAt: new Date(now + OAUTH_REFRESH_TTL_SECONDS * 1000),
  });
  return { access_token: access.token, token_type: "Bearer", expires_in: OAUTH_ACCESS_TTL_SECONDS, refresh_token: refresh.token, scope: scopes.join(" ") };
}

export async function exchangeAuthorizationCode(input: {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
  codeVerifier: string;
}): Promise<OAuthTokenSet> {
  const app = assertCodeClient(await clientById(input.clientId), input.clientSecret);
  if (!input.code?.startsWith("cln_oac_")) throw new OAuthFlowError("invalid_grant", "Authorization code is invalid.", false, 400);
  const hash = hashToken(input.code);
  const cached = await readCachedCode(hash);
  const consumed = await getDb()
    .update(oauthCodes)
    .set({ consumedAt: new Date() })
    .where(and(eq(oauthCodes.codeHash, hash), isNull(oauthCodes.consumedAt), gt(oauthCodes.expiresAt, new Date())))
    .returning();
  await forgetCode(hash);
  const row = consumed[0];
  if (!row) throw new OAuthFlowError("invalid_grant", "Authorization code is invalid or expired.", false, 400);
  const redirectUri = row.redirectUri;
  const challenge = row.codeChallenge;
  const appId = row.appId;
  if (cached && (cached.redirectUri !== redirectUri || cached.codeChallenge !== challenge || cached.appId !== appId)) {
    throw new OAuthFlowError("invalid_grant", "Authorization code is invalid.", false, 400);
  }
  if (appId !== app.id || redirectUri !== input.redirectUri || !verifyPkceS256(input.codeVerifier, challenge)) {
    throw new OAuthFlowError("invalid_grant", "Authorization code is invalid.", false, 400);
  }
  if (app.tokenEndpointAuthMethod === "none" && !redirectUriAllowed(app.redirectUris ?? [], redirectUri)) {
    throw new OAuthFlowError("invalid_grant", "Redirect URI is no longer registered.", false, 400);
  }
  const [grant] = await getDb().select().from(oauthAuthorizations).where(eq(oauthAuthorizations.id, row.authorizationId)).limit(1);
  if (!grant || grant.revokedAt) throw new OAuthFlowError("invalid_grant", "Grant was revoked.", false, 400);
  return insertToken(grant.id, row.scopes ?? []);
}

export async function refreshOAuthToken(input: { clientId: string; clientSecret: string; refreshToken: string; scope?: string }): Promise<OAuthTokenSet> {
  const app = assertCodeClient(await clientById(input.clientId), input.clientSecret);
  if (!input.refreshToken?.startsWith("cln_ort_")) throw new OAuthFlowError("invalid_grant", "Refresh token is invalid.", false, 400);
  const hash = hashToken(input.refreshToken);
  const [token] = await getDb().select().from(oauthTokens).where(eq(oauthTokens.refreshHash, hash)).limit(1);
  if (!token) {
    const [replay] = await getDb().select().from(oauthTokens).where(eq(oauthTokens.previousRefreshHash, hash)).limit(1);
    if (replay) {
      await getDb().update(oauthTokens).set({ revokedAt: new Date() }).where(eq(oauthTokens.authorizationId, replay.authorizationId));
      await getDb().update(oauthAuthorizations).set({ revokedAt: new Date() }).where(eq(oauthAuthorizations.id, replay.authorizationId));
    }
    throw new OAuthFlowError("invalid_grant", "Refresh token is invalid.", false, 400);
  }
  const [grant] = await getDb().select().from(oauthAuthorizations).where(eq(oauthAuthorizations.id, token.authorizationId)).limit(1);
  if (!grant || grant.revokedAt || grant.appId !== app.id || token.revokedAt || token.refreshExpiresAt.getTime() <= Date.now()) {
    throw new OAuthFlowError("invalid_grant", "Refresh token is invalid.", false, 400);
  }
  const requested = parseScopeParam(input.scope);
  let scopes = token.scopes.filter((scope) => (grant.scopes ?? []).includes(scope));
  if (requested.length > 0) {
    const granted = grantTokenScopes(app.isAgent, requested, grant.scopes ?? []);
    if (!granted.ok) throw new OAuthFlowError("invalid_scope", `Scope is not allowed: ${granted.scope}`, false, 400);
    const held = new Set(token.scopes);
    if (granted.scopes.some((scope) => !held.has(scope))) throw new OAuthFlowError("invalid_scope", "Refresh cannot expand scopes.", false, 400);
    scopes = granted.scopes;
  }
  if (scopes.length === 0) throw new OAuthFlowError("invalid_scope", "No scopes remain on this grant.", false, 400);
  const access = mint("cln_oat");
  const refresh = mint("cln_ort");
  const now = Date.now();
  const rotated = await getDb()
    .update(oauthTokens)
    .set({
      previousRefreshHash: token.refreshHash,
      accessHash: access.hash,
      refreshHash: refresh.hash,
      scopes,
      expiresAt: new Date(now + OAUTH_ACCESS_TTL_SECONDS * 1000),
      refreshExpiresAt: new Date(now + OAUTH_REFRESH_TTL_SECONDS * 1000),
      revokedAt: null,
    })
    .where(and(eq(oauthTokens.id, token.id), eq(oauthTokens.refreshHash, hash), isNull(oauthTokens.revokedAt)))
    .returning({ id: oauthTokens.id });
  if (!rotated[0]) throw new OAuthFlowError("invalid_grant", "Refresh token is invalid.", false, 400);
  return { access_token: access.token, token_type: "Bearer", expires_in: OAUTH_ACCESS_TTL_SECONDS, refresh_token: refresh.token, scope: scopes.join(" ") };
}

export async function revokeOAuthToken(input: { clientId: string; clientSecret: string; token: string }): Promise<void> {
  const app = assertClient(await clientById(input.clientId), input.clientSecret);
  if (!input.token) return;
  const hash = hashToken(input.token);
  const [byAccess] = await getDb().select().from(oauthTokens).where(eq(oauthTokens.accessHash, hash)).limit(1);
  const [byRefresh] = byAccess ? [byAccess] : await getDb().select().from(oauthTokens).where(eq(oauthTokens.refreshHash, hash)).limit(1);
  const row = byAccess ?? byRefresh;
  if (!row) return;
  const [grant] = await getDb().select({ appId: oauthAuthorizations.appId }).from(oauthAuthorizations).where(eq(oauthAuthorizations.id, row.authorizationId)).limit(1);
  if (!grant || grant.appId !== app.id) return;
  await getDb().update(oauthTokens).set({ revokedAt: new Date() }).where(eq(oauthTokens.id, row.id));
}

export async function authenticateOAuthAccessToken(token: string): Promise<OAuthAccess | null> {
  if (!token.startsWith("cln_oat_")) return null;
  const hash = hashToken(token);
  const [row] = await getDb()
    .select({
      tokenId: oauthTokens.id,
      scopes: oauthTokens.scopes,
      expiresAt: oauthTokens.expiresAt,
      revokedAt: oauthTokens.revokedAt,
      lastUsedAt: oauthTokens.lastUsedAt,
      authorizationId: oauthAuthorizations.id,
      grantRevoked: oauthAuthorizations.revokedAt,
      actor: oauthAuthorizations.actor,
      appId: oauthApps.id,
      enabled: oauthApps.enabled,
      isAgent: oauthApps.isAgent,
      userId: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      status: users.status,
    })
    .from(oauthTokens)
    .innerJoin(oauthAuthorizations, eq(oauthTokens.authorizationId, oauthAuthorizations.id))
    .innerJoin(oauthApps, eq(oauthAuthorizations.appId, oauthApps.id))
    .innerJoin(users, eq(oauthAuthorizations.userId, users.id))
    .where(eq(oauthTokens.accessHash, hash))
    .limit(1);
  if (!row || row.revokedAt || row.grantRevoked || !row.enabled) return null;
  if (row.expiresAt.getTime() <= Date.now()) return null;
  if (row.status !== "active" || (row.role !== "admin" && row.role !== "member")) return null;
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
    await getDb().update(oauthTokens).set({ lastUsedAt: new Date() }).where(eq(oauthTokens.id, row.tokenId));
  }
  return {
    user: { id: row.userId, email: row.email, name: row.name, role: row.role, status: row.status },
    scopes: row.scopes ?? [],
    appId: row.appId,
    authorizationId: row.authorizationId,
    tokenId: row.tokenId,
    actor: row.actor === "app" ? "app" : "user",
    isAgent: row.isAgent,
    expiresAt: row.expiresAt.toISOString(),
  };
}

export async function introspectOAuthToken(input: { clientId: string; clientSecret: string; token: string }): Promise<Record<string, unknown>> {
  assertClient(await clientById(input.clientId), input.clientSecret);
  const access = input.token?.startsWith("cln_oat_") ? await authenticateOAuthAccessToken(input.token) : null;
  if (!access) return { active: false };
  const app = await getOAuthAppById(access.appId);
  return {
    active: true,
    scope: access.scopes.join(" "),
    client_id: app?.clientId ?? "",
    username: access.user.email,
    sub: access.user.id,
    token_type: "Bearer",
    exp: Math.floor(new Date(access.expiresAt).getTime() / 1000),
  };
}

export async function listOAuthAuthorizations(filter: { appId?: string } = {}): Promise<(AuthorizationView & { userId: string })[]> {
  const rows = await getDb()
    .select({
      id: oauthAuthorizations.id,
      userId: oauthAuthorizations.userId,
      appId: oauthApps.id,
      appName: oauthApps.name,
      clientId: oauthApps.clientId,
      developer: oauthApps.developer,
      isAgent: oauthApps.isAgent,
      scopes: oauthAuthorizations.scopes,
      actor: oauthAuthorizations.actor,
      createdAt: oauthAuthorizations.createdAt,
      revokedAt: oauthAuthorizations.revokedAt,
    })
    .from(oauthAuthorizations)
    .innerJoin(oauthApps, eq(oauthAuthorizations.appId, oauthApps.id))
    .where(filter.appId ? eq(oauthAuthorizations.appId, filter.appId) : undefined)
    .orderBy(desc(oauthAuthorizations.createdAt))
    .limit(100);
  const views: (AuthorizationView & { userId: string })[] = [];
  for (const row of rows) {
    if (row.revokedAt) continue;
    const [token] = await getDb()
      .select({ lastUsedAt: oauthTokens.lastUsedAt })
      .from(oauthTokens)
      .where(eq(oauthTokens.authorizationId, row.id))
      .orderBy(desc(oauthTokens.lastUsedAt))
      .limit(1);
    views.push({
      id: row.id,
      userId: row.userId,
      appId: row.appId,
      appName: row.appName,
      clientId: row.clientId,
      developer: row.developer,
      isAgent: row.isAgent,
      scopes: row.scopes ?? [],
      actor: row.actor === "app" ? "app" : "user",
      createdAt: row.createdAt.toISOString(),
      revokedAt: null,
      lastUsedAt: token?.lastUsedAt ? token.lastUsedAt.toISOString() : null,
    });
  }
  return views;
}

export async function listAuthorizationsForUser(userId: string): Promise<AuthorizationView[]> {
  const rows = await getDb()
    .select({
      id: oauthAuthorizations.id,
      appId: oauthApps.id,
      appName: oauthApps.name,
      clientId: oauthApps.clientId,
      developer: oauthApps.developer,
      isAgent: oauthApps.isAgent,
      scopes: oauthAuthorizations.scopes,
      actor: oauthAuthorizations.actor,
      createdAt: oauthAuthorizations.createdAt,
      revokedAt: oauthAuthorizations.revokedAt,
    })
    .from(oauthAuthorizations)
    .innerJoin(oauthApps, eq(oauthAuthorizations.appId, oauthApps.id))
    .where(eq(oauthAuthorizations.userId, userId))
    .orderBy(desc(oauthAuthorizations.createdAt));
  const views: AuthorizationView[] = [];
  for (const row of rows) {
    if (row.revokedAt) continue;
    const [token] = await getDb()
      .select({ lastUsedAt: oauthTokens.lastUsedAt })
      .from(oauthTokens)
      .where(eq(oauthTokens.authorizationId, row.id))
      .orderBy(desc(oauthTokens.lastUsedAt))
      .limit(1);
    views.push({
      id: row.id,
      appId: row.appId,
      appName: row.appName,
      clientId: row.clientId,
      developer: row.developer,
      isAgent: row.isAgent,
      scopes: row.scopes ?? [],
      actor: row.actor === "app" ? "app" : "user",
      createdAt: row.createdAt.toISOString(),
      revokedAt: null,
      lastUsedAt: token?.lastUsedAt ? token.lastUsedAt.toISOString() : null,
    });
  }
  return views;
}

export async function revokeAuthorization(id: string, actor: { id: string; role: "admin" | "member" }): Promise<{ appId: string; userId: string }> {
  const [grant] = await getDb().select().from(oauthAuthorizations).where(eq(oauthAuthorizations.id, id)).limit(1);
  if (!grant || (grant.userId !== actor.id && actor.role !== "admin")) throw new Error("Authorization not found.");
  await getDb().update(oauthAuthorizations).set({ revokedAt: new Date() }).where(eq(oauthAuthorizations.id, id));
  await getDb().update(oauthTokens).set({ revokedAt: new Date() }).where(and(eq(oauthTokens.authorizationId, id), isNull(oauthTokens.revokedAt)));
  return { appId: grant.appId, userId: grant.userId };
}

export async function loadWebhookConfig(appId: string): Promise<{ url: string; secretEnc: string | null; connectorId: string | null; enabled: boolean; name: string } | null> {
  const [row] = await getDb().select().from(oauthApps).where(eq(oauthApps.id, appId)).limit(1);
  if (!row) return null;
  return {
    url: row.webhookUrl ?? "",
    secretEnc: row.webhookSecretEnc,
    connectorId: row.agentMcpConnectorId,
    enabled: row.enabled,
    name: row.name,
  };
}
export type OAuthClientCredentialsToken = {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  scope: string;
};

/**
 * RFC 6749 §4.4 `client_credentials` for apps with `app:m2m`. The token acts as the app on behalf of the
 * admin who registered it (`oauth_apps.created_by`), so `/api/v1/*` and MCP bearer auth accept it unchanged.
 * No refresh token is returned; callers request a new token when this one expires.
 */
export async function issueClientCredentialsToken(input: { clientId: string; clientSecret: string; scope?: string }): Promise<OAuthClientCredentialsToken> {
  const app = assertClient(await clientById(input.clientId), input.clientSecret);
  if (!(app.scopes ?? []).includes(OAUTH_M2M_SCOPE)) {
    throw new OAuthFlowError("unauthorized_client", "This application is not allowed to use the client_credentials grant. Enable \"Use as M2M\".", false, 400);
  }
  if (!app.createdBy) throw new OAuthFlowError("unauthorized_client", "This application has no owner to act for.", false, 400);
  const [owner] = await getDb().select({ id: users.id, role: users.role, status: users.status }).from(users).where(eq(users.id, app.createdBy)).limit(1);
  if (!owner || owner.status !== "active" || (owner.role !== "admin" && owner.role !== "member")) {
    throw new OAuthFlowError("unauthorized_client", "The application owner is not active.", false, 400);
  }
  const requested = parseScopeParam(input.scope);
  const wanted = requested.length > 0 ? requested : defaultTokenScopes(app.isAgent, app.scopes ?? []);
  if (wanted.length === 0) throw new OAuthFlowError("invalid_scope", "The application has no token scopes to grant.", false, 400);
  const granted = grantTokenScopes(app.isAgent, wanted, app.scopes ?? []);
  if (!granted.ok) throw new OAuthFlowError("invalid_scope", `Scope is not allowed: ${granted.scope}`, false, 400);
  const scopes = granted.scopes;

  const [existing] = await getDb()
    .select()
    .from(oauthAuthorizations)
    .where(and(eq(oauthAuthorizations.appId, app.id), eq(oauthAuthorizations.userId, owner.id)))
    .limit(1);
  let authorizationId: string;
  if (!existing) {
    const [created] = await getDb().insert(oauthAuthorizations).values({ appId: app.id, userId: owner.id, scopes, actor: "app" }).onConflictDoNothing().returning({ id: oauthAuthorizations.id });
    if (created) authorizationId = created.id;
    else {
      const [again] = await getDb()
        .select({ id: oauthAuthorizations.id })
        .from(oauthAuthorizations)
        .where(and(eq(oauthAuthorizations.appId, app.id), eq(oauthAuthorizations.userId, owner.id)))
        .limit(1);
      if (!again) throw new OAuthFlowError("server_error", "Could not store the grant.", false, 500);
      authorizationId = again.id;
    }
  } else {
    authorizationId = existing.id;
    const held = new Set(existing.scopes ?? []);
    if (existing.revokedAt) {
      await getDb().update(oauthAuthorizations).set({ scopes, actor: "app", revokedAt: null }).where(eq(oauthAuthorizations.id, existing.id));
    } else if (scopes.some((scope) => !held.has(scope))) {
      await getDb()
        .update(oauthAuthorizations)
        .set({ scopes: [...new Set([...(existing.scopes ?? []), ...scopes])] })
        .where(eq(oauthAuthorizations.id, existing.id));
    }
  }

  const access = mint("cln_oat");
  // `refresh_hash` is NOT NULL. Store an unrevealed hash that expires with the access token.
  const unusedRefresh = mint("cln_ort");
  const expiresAt = new Date(Date.now() + OAUTH_M2M_TTL_SECONDS * 1000);
  await getDb().insert(oauthTokens).values({
    authorizationId,
    accessHash: access.hash,
    refreshHash: unusedRefresh.hash,
    scopes,
    expiresAt,
    refreshExpiresAt: expiresAt,
  });
  return { access_token: access.token, token_type: "Bearer", expires_in: OAUTH_M2M_TTL_SECONDS, scope: scopes.join(" ") };
}

export type DynamicClientRegistration = {
  client_id: string;
  client_secret: string;
  client_id_issued_at: number;
  client_secret_expires_at: 0;
  client_name: string;
  redirect_uris: string[];
  grant_types: string[];
  response_types: string[];
  token_endpoint_auth_method: "client_secret_basic" | "client_secret_post";
  scope: string;
  parent_client_id: string;
};

const DCR_GRANTS = new Set(["authorization_code", "refresh_token"]);

/** Thrown with RFC 7591 §3.2.2 error codes. */
export class DynamicRegistrationError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/** Enabled apps that allow DCR, newest first. */
export async function listDcrParentApps(): Promise<OAuthAppView[]> {
  const rows = await getDb()
    .select()
    .from(oauthApps)
    .where(and(eq(oauthApps.enabled, true), arrayContains(oauthApps.scopes, [OAUTH_DCR_SCOPE])))
    .orderBy(desc(oauthApps.createdAt));
  return rows.map(toView);
}

/**
 * RFC 7591 dynamic client registration. The caller names a parent app (`parent_client_id`, `software_id`, or
 * `client_id`) that has `app:dcr`; when none is given the newest enabled DCR app is used. The new client is a
 * regular OAuth app owned by the parent's creator, limited to the parent's token scopes and the
 * authorization_code + refresh_token grants. The global "DCR registration" flag is checked by the route.
 */
export async function registerDynamicClient(input: {
  parentClientId?: string;
  clientName?: string;
  redirectUris: unknown;
  grantTypes?: unknown;
  responseTypes?: unknown;
  tokenEndpointAuthMethod?: string;
  scope?: string;
  clientUri?: string;
}): Promise<DynamicClientRegistration> {
  let parent: ClientRow | null = null;
  if (input.parentClientId) {
    parent = await clientById(input.parentClientId);
    if (!parent || !parent.enabled || !(parent.scopes ?? []).includes(OAUTH_DCR_SCOPE)) {
      throw new DynamicRegistrationError("invalid_client_metadata", "That client_id does not allow dynamic client registration.", 400);
    }
  } else {
    const [row] = await getDb()
      .select()
      .from(oauthApps)
      .where(and(eq(oauthApps.enabled, true), arrayContains(oauthApps.scopes, [OAUTH_DCR_SCOPE])))
      .orderBy(desc(oauthApps.createdAt))
      .limit(1);
    parent = row ?? null;
    if (!parent) throw new DynamicRegistrationError("invalid_client_metadata", "No application allows dynamic client registration.", 400);
  }

  if (!Array.isArray(input.redirectUris) || input.redirectUris.some((uri) => typeof uri !== "string")) {
    throw new DynamicRegistrationError("invalid_redirect_uri", "redirect_uris must be an array of strings.");
  }
  let redirectUris: string[];
  try {
    redirectUris = assertRedirectUris(input.redirectUris as string[]);
  } catch (error) {
    throw new DynamicRegistrationError("invalid_redirect_uri", error instanceof Error ? error.message : "Invalid redirect_uris.");
  }

  let grantTypes = ["authorization_code", "refresh_token"];
  if (input.grantTypes !== undefined) {
    if (!Array.isArray(input.grantTypes) || input.grantTypes.length === 0 || input.grantTypes.some((grant) => typeof grant !== "string" || !DCR_GRANTS.has(grant))) {
      throw new DynamicRegistrationError("invalid_client_metadata", "grant_types may only include authorization_code and refresh_token.");
    }
    grantTypes = [...new Set(input.grantTypes as string[])];
  }
  if (input.responseTypes !== undefined) {
    if (!Array.isArray(input.responseTypes) || input.responseTypes.some((type) => type !== "code")) {
      throw new DynamicRegistrationError("invalid_client_metadata", "response_types may only include code.");
    }
  }
  // DCR stays confidential. Public clients are CIMD (`FEATURE_CIMD`), which stores token_endpoint_auth_method `none` and no secret.
  const method = input.tokenEndpointAuthMethod === "client_secret_basic" ? "client_secret_basic" : "client_secret_post";

  const parentTokenScopes: string[] = (parent.scopes ?? []).filter((scope) => (OAUTH_TOKEN_SCOPES as readonly string[]).includes(scope));
  if (parentTokenScopes.length === 0) throw new DynamicRegistrationError("invalid_client_metadata", "The parent application has no token scopes.");
  const requested = parseScopeParam(input.scope);
  let scopes = parentTokenScopes;
  if (requested.length > 0) {
    const bad = requested.find((scope) => !parentTokenScopes.includes(scope));
    if (bad) throw new DynamicRegistrationError("invalid_client_metadata", `Scope is not allowed: ${bad}`);
    scopes = requested;
  }

  const name = (input.clientName?.trim() || "MCP client").slice(0, 80);
  const clientUri = input.clientUri?.trim() ?? "";
  const clientId = `cln_app_${randomBytes(12).toString("base64url")}`;
  const secret = mint("cln_sec");
  const [row] = await getDb()
    .insert(oauthApps)
    .values({
      name,
      description: `Dynamically registered via ${parent.name} (${parent.clientId}).`.slice(0, 500),
      developer: (parent.developer || parent.name).slice(0, 120),
      developerUrl: (/^https?:\/\//.test(clientUri) ? clientUri : parent.developerUrl).slice(0, 300),
      clientId,
      clientSecretHash: secret.hash,
      redirectUris,
      scopes: scopes as OAuthScope[],
      isAgent: false,
      createdBy: parent.createdBy,
    })
    .returning();
  if (!row) throw new DynamicRegistrationError("server_error", "Failed to register the client.", 500);
  return {
    client_id: row.clientId,
    client_secret: secret.token,
    client_id_issued_at: Math.floor(row.createdAt.getTime() / 1000),
    client_secret_expires_at: 0,
    client_name: row.name,
    redirect_uris: row.redirectUris ?? [],
    grant_types: grantTypes,
    response_types: ["code"],
    token_endpoint_auth_method: method,
    scope: scopes.join(" "),
    parent_client_id: parent.clientId,
  };
}
