import { appOrigin } from "./github-app.js";

/**
 * Member GitHub account linking via a classic GitHub OAuth App.
 * Reads GITHUB_OAUTH_CLIENT_ID / GITHUB_OAUTH_CLIENT_SECRET from process.env.
 */
export const GITHUB_OAUTH_SCOPES = ["read:user", "user:email"] as const;

export function githubOAuthConfigured(): boolean {
  return Boolean(process.env.GITHUB_OAUTH_CLIENT_ID?.trim() && process.env.GITHUB_OAUTH_CLIENT_SECRET?.trim());
}

export function githubOAuthRedirectUri(): string {
  return `${appOrigin()}/api/integrations/github/oauth/callback`;
}

export function githubOAuthAuthorizeUrl(state: string): string {
  if (!githubOAuthConfigured()) throw new Error("GitHub OAuth is not configured.");
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", process.env.GITHUB_OAUTH_CLIENT_ID!.trim());
  url.searchParams.set("redirect_uri", githubOAuthRedirectUri());
  url.searchParams.set("scope", GITHUB_OAUTH_SCOPES.join(" "));
  url.searchParams.set("state", state);
  url.searchParams.set("allow_signup", "false");
  return url.toString();
}

export type GithubOAuthTokens = { accessToken: string; refreshToken: string | null; expiresAt: string | null; scopes: string[] };

export async function exchangeGithubOAuthCode(code: string): Promise<GithubOAuthTokens> {
  if (!githubOAuthConfigured()) throw new Error("GitHub OAuth is not configured.");
  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json", "user-agent": "cline" },
    body: JSON.stringify({
      client_id: process.env.GITHUB_OAUTH_CLIENT_ID!.trim(),
      client_secret: process.env.GITHUB_OAUTH_CLIENT_SECRET!.trim(),
      code,
      redirect_uri: githubOAuthRedirectUri(),
    }),
  });
  const data = (await response.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string };
  if (!response.ok || !data.access_token) throw new Error(`GitHub token exchange failed${data.error ? ` (${data.error})` : ""}.`);
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    expiresAt: data.expires_in ? new Date(Date.now() + data.expires_in * 1000).toISOString() : null,
    scopes: (data.scope ?? "").split(/[ ,]+/).filter(Boolean),
  };
}

export type GithubProfile = { id: number; login: string; name: string | null; avatarUrl: string | null; email: string | null };

async function githubUserApi<T>(token: string, path: string): Promise<T> {
  const response = await fetch(`https://api.github.com${path}`, {
    headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token}`, "user-agent": "cline", "x-github-api-version": "2022-11-28" },
  });
  if (!response.ok) throw new Error(`GitHub ${response.status} for ${path}`);
  return (await response.json()) as T;
}

export async function fetchGithubProfile(token: string): Promise<GithubProfile> {
  const user = await githubUserApi<{ id: number; login: string; name: string | null; avatar_url: string | null; email: string | null }>(token, "/user");
  let email = user.email;
  if (!email) {
    const emails = await githubUserApi<Array<{ email: string; primary: boolean; verified: boolean }>>(token, "/user/emails").catch(() => []);
    email = emails.find((item) => item.primary && item.verified)?.email ?? emails.find((item) => item.verified)?.email ?? null;
  }
  return { id: user.id, login: user.login, name: user.name, avatarUrl: user.avatar_url, email };
}
