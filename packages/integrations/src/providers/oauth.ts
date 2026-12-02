import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { authSecret, getEnv, type IntegrationProvider } from "@cline/config";
import { upsertProviderConnection } from "@cline/db";

export const OAUTH_STATE_COOKIE = "integration_oauth_state";

type OAuthSpec = {
  id: IntegrationProvider;
  slug: string;
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
  clientId: () => string;
  clientSecret: () => string;
  manualToken: boolean;
};

function sheetsClientId(): string {
  return getEnv().GOOGLE_SHEETS_CLIENT_ID || getEnv().GOOGLE_CALENDAR_CLIENT_ID;
}

function sheetsClientSecret(): string {
  return getEnv().GOOGLE_SHEETS_CLIENT_SECRET || getEnv().GOOGLE_CALENDAR_CLIENT_SECRET;
}

const SPECS: OAuthSpec[] = [
  {
    id: "notion",
    slug: "notion",
    authorizeUrl: "https://api.notion.com/v1/oauth/authorize",
    tokenUrl: "https://api.notion.com/v1/oauth/token",
    scopes: [],
    clientId: () => getEnv().NOTION_CLIENT_ID,
    clientSecret: () => getEnv().NOTION_CLIENT_SECRET,
    manualToken: true,
  },
  {
    id: "figma",
    slug: "figma",
    authorizeUrl: "https://www.figma.com/oauth",
    tokenUrl: "https://api.figma.com/v1/oauth/token",
    scopes: ["file_read"],
    clientId: () => getEnv().FIGMA_CLIENT_ID,
    clientSecret: () => getEnv().FIGMA_CLIENT_SECRET,
    manualToken: true,
  },
  {
    id: "google_sheets",
    slug: "google-sheets",
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: ["https://www.googleapis.com/auth/spreadsheets", "https://www.googleapis.com/auth/drive.file"],
    clientId: sheetsClientId,
    clientSecret: sheetsClientSecret,
    manualToken: false,
  },
];

export function oauthSpec(slug: string): OAuthSpec | null {
  return SPECS.find((spec) => spec.slug === slug || spec.id === slug) ?? null;
}

export function signOAuthState(payload: string): string {
  const mac = createHmac("sha256", authSecret(getEnv())).update(payload).digest("hex");
  return `${payload}.${mac}`;
}

export function readOAuthState(value: string | undefined, cookie: string | undefined): { provider: string; nonce: string } | null {
  if (!value || !cookie) return null;
  const dot = value.lastIndexOf(".");
  if (dot < 0) return null;
  const payload = value.slice(0, dot);
  const mac = value.slice(dot + 1);
  const expected = createHmac("sha256", authSecret(getEnv())).update(payload).digest("hex");
  const left = Buffer.from(mac);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  const [provider, nonce] = payload.split(":");
  if (!provider || !nonce || nonce !== cookie) return null;
  return { provider, nonce };
}

export function newOAuthNonce(): string {
  return randomBytes(16).toString("hex");
}

export function authorizeRedirect(spec: OAuthSpec, state: string): string {
  const url = new URL(spec.authorizeUrl);
  url.searchParams.set("client_id", spec.clientId());
  url.searchParams.set("redirect_uri", `${getEnv().APP_ORIGIN}/api/integrations/${spec.slug}/oauth/callback`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  if (spec.scopes.length) url.searchParams.set("scope", spec.scopes.join(" "));
  if (spec.id === "google_sheets") url.searchParams.set("access_type", "offline");
  return url.toString();
}

export async function exchangeOAuthCode(spec: OAuthSpec, code: string): Promise<{ accessToken: string; refreshToken: string | null }> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: `${getEnv().APP_ORIGIN}/api/integrations/${spec.slug}/oauth/callback`,
    client_id: spec.clientId(),
    client_secret: spec.clientSecret(),
  });
  const headers: Record<string, string> = { "content-type": "application/x-www-form-urlencoded" };
  if (spec.id === "notion") {
    headers.authorization = `Basic ${Buffer.from(`${spec.clientId()}:${spec.clientSecret()}`).toString("base64")}`;
  }
  const response = await fetch(spec.tokenUrl, { method: "POST", headers, body, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error("OAuth token exchange failed.");
  const json = (await response.json()) as { access_token?: string; refresh_token?: string };
  if (!json.access_token) throw new Error("OAuth token exchange failed.");
  await upsertProviderConnection({
    provider: spec.id,
    scope: "workspace",
    secrets: { accessToken: json.access_token, ...(json.refresh_token ? { refreshToken: json.refresh_token } : {}) },
    meta: { auth: "oauth" },
  });
  return { accessToken: json.access_token, refreshToken: json.refresh_token ?? null };
}
