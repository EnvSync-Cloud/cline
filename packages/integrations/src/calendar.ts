import { getEnv } from "@cline/config";
import { authSecret } from "@cline/config";
import { signWsToken, verifyWsToken } from "@cline/helpers";

export function calendarConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.GOOGLE_CALENDAR_CLIENT_ID && env.GOOGLE_CALENDAR_CLIENT_SECRET);
}

function redirectUri(): string {
  const origin = (getEnv().APP_ORIGIN || getEnv().NEXT_PUBLIC_APP_URL).replace(/\/$/, "");
  return `${origin}/api/auth/calendar/callback`;
}

export function calendarState(userId: string): string {
  return `cal.${signWsToken(userId, authSecret(), 600)}`;
}

export function readCalendarState(state: string | null): string | null {
  if (!state?.startsWith("cal.")) return null;
  return verifyWsToken(state.slice(4), authSecret())?.sub ?? null;
}

export function calendarAuthorizeUrl(userId: string): string {
  if (!calendarConfigured()) throw new Error("Google Calendar is not configured.");
  const env = getEnv();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", env.GOOGLE_CALENDAR_CLIENT_ID);
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "https://www.googleapis.com/auth/calendar.readonly");
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", calendarState(userId));
  return url.toString();
}

export type CalendarTokens = { accessToken: string; refreshToken: string | null; expiresAt: string | null };

export async function exchangeCalendarCode(code: string): Promise<CalendarTokens> {
  if (!calendarConfigured()) throw new Error("Google Calendar is not configured.");
  const env = getEnv();
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CALENDAR_CLIENT_ID,
      client_secret: env.GOOGLE_CALENDAR_CLIENT_SECRET,
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
    }),
  });
  if (!response.ok) throw new Error("Google Calendar did not accept the authorization code.");
  const body = (await response.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
  if (!body.access_token) throw new Error("Google Calendar did not return an access token.");
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? null,
    expiresAt: body.expires_in ? new Date(Date.now() + body.expires_in * 1000).toISOString() : null,
  };
}

export async function refreshCalendarAccess(refreshToken: string): Promise<CalendarTokens> {
  if (!calendarConfigured()) throw new Error("Google Calendar is not configured.");
  const env = getEnv();
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: env.GOOGLE_CALENDAR_CLIENT_ID,
      client_secret: env.GOOGLE_CALENDAR_CLIENT_SECRET,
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
