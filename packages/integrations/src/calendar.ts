import { randomBytes, timingSafeEqual } from "node:crypto";
import { authSecret, getEnv } from "@cline/config";
import { getIntegration, saveIntegration } from "@cline/db";
import { decryptSecret, encryptSecret, signWsToken, verifyWsToken } from "@cline/helpers";

export type CalendarCredentials = { clientId: string; clientSecret: string; source: "account" | "env" };

export const CALENDAR_SCOPES = ["openid", "email", "https://www.googleapis.com/auth/calendar.readonly"] as const;
export const CALENDAR_STATE_COOKIE = "cline_gcal_oauth_state";

function envCredentials(): CalendarCredentials | null {
  const env = getEnv();
  if (!env.GOOGLE_CALENDAR_CLIENT_ID || !env.GOOGLE_CALENDAR_CLIENT_SECRET) return null;
  return { clientId: env.GOOGLE_CALENDAR_CLIENT_ID, clientSecret: env.GOOGLE_CALENDAR_CLIENT_SECRET, source: "env" };
}

/** True when the server env defines a Google OAuth client (used as a fallback for members who saved none). */
export function calendarConfigured(): boolean {
  return Boolean(envCredentials());
}

/** The exact redirect URI to register in Google Cloud Console. */
export function calendarRedirectUri(): string {
  const origin = (getEnv().APP_ORIGIN || getEnv().NEXT_PUBLIC_APP_URL).replace(/\/$/, "");
  return `${origin}/api/integrations/google-calendar/oauth/callback`;
}

type CalendarMeta = Record<string, unknown>;

async function calendarRow(userId: string) {
  const row = await getIntegration("google_calendar", "user", userId);
  const meta = (row?.meta && typeof row.meta === "object" ? row.meta : {}) as CalendarMeta;
  return { row, meta };
}

/** OAuth client saved by the member (secret decrypted), falling back to the server env. */
export async function getCalendarCredentials(userId: string): Promise<CalendarCredentials | null> {
  const { meta } = await calendarRow(userId);
  if (typeof meta.clientId === "string" && meta.clientId && typeof meta.clientSecretEnc === "string") {
    try {
      return { clientId: meta.clientId, clientSecret: decryptSecret(meta.clientSecretEnc), source: "account" };
    } catch {
      // fall through to the env client when the stored secret cannot be decrypted
    }
  }
  return envCredentials();
}

export type CalendarAccountSummary = {
  clientId: string | null;
  hasSecret: boolean;
  source: "account" | "env" | null;
  connected: boolean;
  email: string | null;
};

export async function getCalendarAccountSummary(userId: string): Promise<CalendarAccountSummary> {
  const { row, meta } = await calendarRow(userId);
  const credentials = await getCalendarCredentials(userId);
  return {
    clientId: credentials?.source === "account" ? credentials.clientId : null,
    hasSecret: Boolean(credentials),
    source: credentials?.source ?? null,
    connected: Boolean(row?.accessEnc) && row?.status !== "disconnected",
    email: row?.accessEnc && row.status !== "disconnected" ? (row.externalLogin ?? (typeof meta.email === "string" ? meta.email : null)) : null,
  };
}

/** Saves the member's Google OAuth client. A blank secret keeps the stored one. Changing the client id drops existing tokens. */
export async function saveCalendarCredentials(userId: string, clientId: string, clientSecret?: string): Promise<void> {
  const id = clientId.trim();
  if (!id || id.length > 300) throw new Error("Enter the Google OAuth client ID.");
  const { row, meta } = await calendarRow(userId);
  const secret = clientSecret?.trim();
  if (!secret && typeof meta.clientSecretEnc !== "string") throw new Error("Enter the Google OAuth client secret.");
  if (secret && secret.length > 500) throw new Error("That client secret looks too long.");
  const changed = Boolean(row?.accessEnc) && meta.clientId !== id;
  await saveIntegration({
    provider: "google_calendar",
    scope: "user",
    userId,
    accessEnc: changed ? null : undefined,
    refreshEnc: changed ? null : undefined,
    status: row?.accessEnc && !changed && row.status !== "disconnected" ? "connected" : "configured",
    meta: { ...meta, clientId: id, clientSecretEnc: secret ? encryptSecret(secret) : meta.clientSecretEnc },
  });
}

/** Stores freshly issued tokens plus the authorized Google account, keeping the saved OAuth client. */
export async function saveCalendarTokens(userId: string, tokens: CalendarTokens, email: string | null): Promise<void> {
  const { meta } = await calendarRow(userId);
  await saveIntegration({
    provider: "google_calendar",
    scope: "user",
    userId,
    externalLogin: email ?? undefined,
    accessEnc: encryptSecret(tokens.accessToken),
    refreshEnc: tokens.refreshToken ? encryptSecret(tokens.refreshToken) : undefined,
    status: "connected",
    meta: { ...meta, email, expiresAt: tokens.expiresAt, connectedAt: new Date().toISOString() },
  });
}

/** Persists a refreshed access token without losing the saved OAuth client. */
export async function saveRefreshedCalendarAccess(userId: string, tokens: CalendarTokens): Promise<void> {
  const { meta } = await calendarRow(userId);
  await saveIntegration({ provider: "google_calendar", scope: "user", userId, accessEnc: encryptSecret(tokens.accessToken), status: "connected", meta: { ...meta, expiresAt: tokens.expiresAt } });
}

/** Drops the tokens and account but keeps the saved OAuth client so Reconnect is one click. */
export async function clearCalendarTokens(userId: string): Promise<void> {
  const { row, meta } = await calendarRow(userId);
  if (!row) return;
  const { email: _email, expiresAt: _expiresAt, connectedAt: _connectedAt, ...rest } = meta;
  await saveIntegration({ provider: "google_calendar", scope: "user", userId, accessEnc: null, refreshEnc: null, status: "disconnected", meta: rest });
}

function newNonce(): string {
  return randomBytes(16).toString("base64url");
}

export function newCalendarStateNonce(): string {
  return newNonce();
}

/** Signed state bound to the member and an httpOnly nonce cookie (CSRF). */
export function calendarState(userId: string, nonce: string): string {
  return `cal.${signWsToken(`${userId}:${nonce}`, authSecret(), 600)}`;
}

/** Returns the userId when the signature, expiry and the nonce cookie all match. */
export function readCalendarState(state: string | null, nonce: string | null | undefined): string | null {
  if (!state?.startsWith("cal.") || !nonce) return null;
  const claims = verifyWsToken(state.slice(4), authSecret());
  if (!claims) return null;
  const [userId, signedNonce] = claims.sub.split(":");
  if (!userId || !signedNonce) return null;
  const left = Buffer.from(signedNonce);
  const right = Buffer.from(nonce);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  return userId;
}

export function calendarAuthorizeUrl(credentials: CalendarCredentials, state: string): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", credentials.clientId);
  url.searchParams.set("redirect_uri", calendarRedirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", CALENDAR_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  return url.toString();
}

export type CalendarTokens = { accessToken: string; refreshToken: string | null; expiresAt: string | null };

export async function exchangeCalendarCode(code: string, credentials: CalendarCredentials): Promise<CalendarTokens> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      redirect_uri: calendarRedirectUri(),
      grant_type: "authorization_code",
    }),
  });
  if (!response.ok) throw new Error("Google did not accept the authorization code.");
  const body = (await response.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
  if (!body.access_token) throw new Error("Google did not return an access token.");
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? null,
    expiresAt: body.expires_in ? new Date(Date.now() + body.expires_in * 1000).toISOString() : null,
  };
}

/** Email of the Google account that authorized access (needs the `email` scope). */
export async function fetchGoogleAccountEmail(accessToken: string): Promise<string | null> {
  const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${accessToken}` } });
  if (!response.ok) return null;
  const body = (await response.json()) as { email?: string };
  return body.email ?? null;
}

export async function refreshCalendarAccess(refreshToken: string, credentials: CalendarCredentials): Promise<CalendarTokens> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      grant_type: "refresh_token",
    }),
  });
  if (!response.ok) throw new Error("Google Calendar refresh failed.");
  const body = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) throw new Error("Google Calendar refresh failed.");
  return {
    accessToken: body.access_token,
    refreshToken,
    expiresAt: body.expires_in ? new Date(Date.now() + body.expires_in * 1000).toISOString() : null,
  };
}

/** Best-effort revoke so a disconnected token cannot be reused. */
export async function revokeGoogleToken(token: string): Promise<void> {
  try {
    await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token }) });
  } catch {
    // network failure must not block disconnecting locally
  }
}

export type CalendarEvent = { id: string; title: string; start: string | null; htmlLink: string | null };

export async function listUpcomingEvents(accessToken: string): Promise<CalendarEvent[]> {
  const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  url.searchParams.set("maxResults", "8");
  url.searchParams.set("singleEvents", "true");
  url.searchParams.set("orderBy", "startTime");
  url.searchParams.set("timeMin", new Date().toISOString());
  const response = await fetch(url, { headers: { authorization: `Bearer ${accessToken}` } });
  if (response.status === 401) throw new Error("Calendar access expired.");
  if (!response.ok) throw new Error("Could not read Google Calendar.");
  const body = (await response.json()) as { items?: { id?: string; summary?: string; htmlLink?: string; start?: { date?: string; dateTime?: string } }[] };
  return (body.items ?? []).map((item) => ({
    id: item.id ?? "",
    title: item.summary || "Untitled",
    start: item.start?.dateTime ?? item.start?.date ?? null,
    htmlLink: item.htmlLink ?? null,
  }));
}
