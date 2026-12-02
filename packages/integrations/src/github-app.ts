import { createSign, randomBytes, timingSafeEqual } from "node:crypto";
import { authSecret, getEnv } from "@cline/config";
import { getIntegration, saveIntegration } from "@cline/db";
import { decryptSecret, encryptSecret, signWsToken, verifyWsToken } from "@cline/helpers";

/**
 * Org-level GitHub App registered through the GitHub App Manifest flow.
 * Single-org (PLAN.md Part A): the app lives in `meta.githubApp` on the
 * `integration_connections` row with provider "github" and scope "workspace".
 * Secret fields are stored encrypted with `encryptSecret` (AES-256-GCM).
 */
export type GithubAppStatus = "pending_install" | "connected" | "disconnected";

export type StoredGithubApp = {
  appId: number;
  slug: string;
  name: string;
  clientId: string;
  htmlUrl: string;
  ownerLogin: string | null;
  installationId: number | null;
  installedAt: string | null;
  status: GithubAppStatus;
  createdByUserId: string | null;
  registeredAt: string;
  clientSecretEnc: string;
  privateKeyEnc: string;
  webhookSecretEnc: string | null;
};

export type GithubAppSummary = Omit<StoredGithubApp, "clientSecretEnc" | "privateKeyEnc" | "webhookSecretEnc"> & {
  installUrl: string;
  manageUrl: string | null;
  hasWebhookSecret: boolean;
};

export const GITHUB_APP_PERMISSIONS = {
  issues: "write",
  pull_requests: "write",
  contents: "read",
  metadata: "read",
  checks: "read",
  statuses: "read",
} as const;

/** `installation` and `installation_repositories` are always delivered to GitHub Apps and cannot be listed here. */
export const GITHUB_APP_EVENTS = ["issues", "pull_request", "push", "issue_comment", "pull_request_review", "check_run", "status"] as const;

export function appOrigin(): string {
  const env = getEnv();
  return (env.APP_ORIGIN || env.NEXT_PUBLIC_APP_URL).replace(/\/$/, "");
}

function isPublicHost(origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host === "::1" || host === "[::1]") return false;
    if (/^(127|10)\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

/** Public origin GitHub can deliver webhooks to. Set GITHUB_APP_PUBLIC_URL to a tunnel (ngrok/cloudflared) for local dev. */
export function publicWebhookOrigin(): string | null {
  const candidate = (process.env.GITHUB_APP_PUBLIC_URL?.trim() || appOrigin()).replace(/\/$/, "");
  return isPublicHost(candidate) ? candidate : null;
}

export function buildGithubAppManifest(options: { name?: string } = {}) {
  const origin = appOrigin();
  const hookOrigin = publicWebhookOrigin();
  const name = (options.name?.trim() || `Cline ${randomBytes(3).toString("hex")}`).slice(0, 34);
  return {
    name,
    url: origin,
    description: "Cline issue tracking: links issues, pull requests, pushes and checks.",
    // GitHub requires hook_attributes.url even when inactive and rejects localhost hook URLs.
    hook_attributes: hookOrigin ? { url: `${hookOrigin}/api/webhooks/github`, active: true } : { url: "https://example.com/api/webhooks/github", active: false },
    redirect_url: `${origin}/api/integrations/github/manifest/callback`,
    setup_url: `${origin}/api/integrations/github/setup`,
    setup_on_update: true,
    public: false,
    default_permissions: { ...GITHUB_APP_PERMISSIONS },
    default_events: hookOrigin ? [...GITHUB_APP_EVENTS] : [],
  };
}

export function githubAppRegisterUrl(state: string, org?: string | null): string {
  const slug = org?.trim();
  if (slug && !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(slug)) throw new Error("GitHub organization names use letters, numbers, and hyphens.");
  const base = slug ? `https://github.com/organizations/${encodeURIComponent(slug)}/settings/apps/new` : "https://github.com/settings/apps/new";
  return `${base}?state=${encodeURIComponent(state)}`;
}

/* ---------- CSRF state: signed token bound to the user and an httpOnly nonce cookie ---------- */

export type GithubStateKind = "manifest" | "oauth";
export const GITHUB_STATE_COOKIE = { manifest: "cline_gh_app_state", oauth: "cline_gh_oauth_state" } as const;
const STATE_PREFIX = { manifest: "ghm.", oauth: "gho." } as const;

export function newGithubStateNonce(): string {
  return randomBytes(18).toString("base64url");
}

export function signGithubState(kind: GithubStateKind, userId: string, nonce: string, ttlSeconds = 3600): string {
  return `${STATE_PREFIX[kind]}${signWsToken(`${userId}:${nonce}`, authSecret(), ttlSeconds)}`;
}

/** Returns the userId when the state signature, expiry and nonce cookie all match. */
export function readGithubState(kind: GithubStateKind, state: string | null | undefined, nonce: string | null | undefined): string | null {
  if (!state || !nonce || !state.startsWith(STATE_PREFIX[kind])) return null;
  const claims = verifyWsToken(state.slice(STATE_PREFIX[kind].length), authSecret());
  if (!claims) return null;
  const [userId, signedNonce] = claims.sub.split(":");
  if (!userId || !signedNonce) return null;
  const left = Buffer.from(signedNonce);
  const right = Buffer.from(nonce);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  return userId;
}

/* ---------- Storage ---------- */

async function workspaceRow() {
  return getIntegration("github", "workspace");
}

function metaOf(row: Awaited<ReturnType<typeof workspaceRow>>): Record<string, unknown> {
  return row?.meta && typeof row.meta === "object" ? { ...(row.meta as Record<string, unknown>) } : {};
}

export async function getStoredGithubApp(): Promise<StoredGithubApp | null> {
  const app = metaOf(await workspaceRow()).githubApp as StoredGithubApp | undefined;
  return app && typeof app.appId === "number" ? app : null;
}

async function writeGithubApp(app: StoredGithubApp | null): Promise<void> {
  const meta = metaOf(await workspaceRow());
  if (app) meta.githubApp = app;
  else delete meta.githubApp;
  await saveIntegration({ provider: "github", scope: "workspace", meta });
}

export function summarizeGithubApp(app: StoredGithubApp): GithubAppSummary {
  const { clientSecretEnc: _c, privateKeyEnc: _p, webhookSecretEnc, ...rest } = app;
  const manageUrl = app.installationId
    ? app.ownerLogin
      ? `https://github.com/organizations/${app.ownerLogin}/settings/installations/${app.installationId}`
      : `https://github.com/settings/installations/${app.installationId}`
    : null;
  return { ...rest, installUrl: `https://github.com/apps/${app.slug}/installations/new`, manageUrl, hasWebhookSecret: Boolean(webhookSecretEnc) };
}

type ManifestConversion = {
  id: number;
  slug: string;
  name: string;
  client_id: string;
  client_secret: string;
  pem: string;
  webhook_secret: string | null;
  html_url: string;
  owner?: { login?: string; type?: string } | null;
};

/** Exchanges the temporary manifest code (valid for one hour) for the app credentials and stores them encrypted. */
export async function convertManifest(code: string, createdByUserId: string): Promise<GithubAppSummary> {
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(code)) throw new Error("Invalid manifest code.");
  const response = await fetch(`https://api.github.com/app-manifests/${encodeURIComponent(code)}/conversions`, {
    method: "POST",
    headers: { accept: "application/vnd.github+json", "user-agent": "cline", "x-github-api-version": "2022-11-28" },
  });
  if (!response.ok) throw new Error(`GitHub manifest conversion failed (${response.status}).`);
  const data = (await response.json()) as ManifestConversion;
  if (!data.id || !data.slug || !data.pem || !data.client_id || !data.client_secret) throw new Error("GitHub returned an incomplete app registration.");
  const app: StoredGithubApp = {
    appId: data.id,
    slug: data.slug,
    name: data.name,
    clientId: data.client_id,
    htmlUrl: data.html_url,
    ownerLogin: data.owner?.type === "Organization" ? (data.owner.login ?? null) : null,
    installationId: null,
    installedAt: null,
    status: "pending_install",
    createdByUserId,
    registeredAt: new Date().toISOString(),
    clientSecretEnc: encryptSecret(data.client_secret),
    privateKeyEnc: encryptSecret(data.pem),
    webhookSecretEnc: data.webhook_secret ? encryptSecret(data.webhook_secret) : null,
  };
  await writeGithubApp(app);
  return summarizeGithubApp(app);
}

/* ---------- App JWT + installation tokens ---------- */

export function githubAppJwt(app: Pick<StoredGithubApp, "appId" | "privateKeyEnc">, now = Math.floor(Date.now() / 1000)): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ iat: now - 60, exp: now + 540, iss: String(app.appId) })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).end().sign(decryptSecret(app.privateKeyEnc)).toString("base64url");
  return `${unsigned}.${signature}`;
}

async function appRequest<T>(app: StoredGithubApp, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: { accept: "application/vnd.github+json", authorization: `Bearer ${githubAppJwt(app)}`, "user-agent": "cline", "x-github-api-version": "2022-11-28" },
  });
  if (!response.ok) throw new Error(`GitHub ${response.status} for ${path}`);
  return (await response.json()) as T;
}

/** Called from the setup_url redirect. Confirms the installation belongs to our app before storing it. */
export async function recordGithubInstallation(installationId: number): Promise<GithubAppSummary> {
  const app = await getStoredGithubApp();
  if (!app) throw new Error("No GitHub App is registered yet.");
  const installation = await appRequest<{ id: number; app_id: number; account?: { login?: string; type?: string } | null }>(app, `/app/installations/${installationId}`);
  if (installation.app_id !== app.appId) throw new Error("That installation belongs to a different GitHub App.");
  const next: StoredGithubApp = {
    ...app,
    installationId: installation.id,
    installedAt: new Date().toISOString(),
    status: "connected",
    ownerLogin: installation.account?.login ?? app.ownerLogin,
  };
  await writeGithubApp(next);
  installationTokenCache = null;
  return summarizeGithubApp(next);
}

export async function disconnectGithubApp(): Promise<void> {
  await writeGithubApp(null);
  installationTokenCache = null;
}

let installationTokenCache: { installationId: number; token: string; expiresAt: number } | null = null;

/** Installation access token for the org GitHub App, or null when it isn't installed. Cached until 5 minutes before expiry. */
export async function installationToken(): Promise<string | null> {
  const app = await getStoredGithubApp();
  if (!app?.installationId || app.status !== "connected") return null;
  if (installationTokenCache?.installationId === app.installationId && installationTokenCache.expiresAt - 300_000 > Date.now()) return installationTokenCache.token;
  try {
    const data = await appRequest<{ token: string; expires_at: string }>(app, `/app/installations/${app.installationId}/access_tokens`, { method: "POST" });
    installationTokenCache = { installationId: app.installationId, token: data.token, expiresAt: Date.parse(data.expires_at) };
    return data.token;
  } catch (error) {
    console.error("[github-app] installation token failed", error instanceof Error ? error.message : "request failed");
    return null;
  }
}

export async function appWebhookSecret(): Promise<string | null> {
  const app = await getStoredGithubApp();
  if (!app?.webhookSecretEnc || app.status === "disconnected") return null;
  try {
    return decryptSecret(app.webhookSecretEnc);
  } catch {
    return null;
  }
}

/** Webhook `installation.deleted`/`suspend` for our installation flips the app back to pending install. */
export async function markGithubAppUninstalled(installationId: number): Promise<boolean> {
  const app = await getStoredGithubApp();
  if (!app || app.installationId !== installationId) return false;
  await writeGithubApp({ ...app, installationId: null, installedAt: null, status: "pending_install" });
  installationTokenCache = null;
  return true;
}
