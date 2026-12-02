import { getEnv } from "@cline/config";
import { findUserByEmail, findValidInvite } from "@cline/db";
import * as oidc from "openid-client";

export type OidcProfile = {
  email: string;
  sub: string;
  name: string | null;
  picture: string | null;
};

type OidcSettings = {
  issuer: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
};

let configuration: Promise<oidc.Configuration> | null = null;

export function getOidcConfig(): OidcSettings | null {
  const env = getEnv();
  if (!env.OIDC_ISSUER_URL || !env.OIDC_CLIENT_ID || !env.OIDC_CLIENT_SECRET) return null;
  return {
    issuer: env.OIDC_ISSUER_URL,
    clientId: env.OIDC_CLIENT_ID,
    clientSecret: env.OIDC_CLIENT_SECRET,
    redirectUri: env.OIDC_REDIRECT_URI,
  };
}

export async function discoverOidc(): Promise<oidc.Configuration> {
  const settings = getOidcConfig();
  if (!settings) throw new Error("OIDC is not configured");
  if (!configuration) {
    configuration = oidc.discovery(new URL(settings.issuer), settings.clientId, settings.clientSecret);
  }
  return configuration;
}

export async function beginOidcLogin(): Promise<{ url: URL; state: string; codeVerifier: string }> {
  const settings = getOidcConfig();
  if (!settings) throw new Error("OIDC is not configured");
  const config = await discoverOidc();
  const codeVerifier = oidc.randomPKCECodeVerifier();
  const state = oidc.randomState();
  const url = oidc.buildAuthorizationUrl(config, {
    redirect_uri: settings.redirectUri,
    scope: "openid email profile",
    code_challenge: await oidc.calculatePKCECodeChallenge(codeVerifier),
    code_challenge_method: "S256",
    state,
  });
  return { url, state, codeVerifier };
}

/**
 * The dev server listens on 0.0.0.0, and Next then reports that bind address as
 * `request.url`. The code was issued for OIDC_REDIRECT_URI, so the token request
 * must repeat that exact URI or the provider rejects it as invalid_grant.
 */
function callbackUrlForGrant(incoming: URL, redirectUri: string): URL {
  const expected = new URL(redirectUri);
  const current = new URL(incoming.href);
  current.protocol = expected.protocol;
  current.hostname = expected.hostname;
  current.port = expected.port;
  current.pathname = expected.pathname;
  current.username = "";
  current.password = "";
  return current;
}

export async function completeOidcLogin(callbackUrl: URL, checks: { expectedState: string; pkceCodeVerifier: string }): Promise<OidcProfile> {
  const settings = getOidcConfig();
  if (!settings) throw new Error("OIDC is not configured");
  const config = await discoverOidc();
  const tokens = await oidc.authorizationCodeGrant(config, callbackUrlForGrant(callbackUrl, settings.redirectUri), checks);
  const claims = tokens.claims();
  const sub = typeof claims?.sub === "string" ? claims.sub : "";
  let email = typeof claims?.email === "string" ? claims.email : "";
  let name = typeof claims?.name === "string" ? claims.name : null;
  let picture = typeof claims?.picture === "string" ? claims.picture : null;
  if ((!email || !name) && tokens.access_token && sub) {
    const info = await oidc.fetchUserInfo(config, tokens.access_token, sub);
    if (!email && typeof info.email === "string") email = info.email;
    if (!name && typeof info.name === "string") name = info.name;
    if (!picture && typeof info.picture === "string") picture = info.picture;
  }
  if (!sub || !email) throw new Error("The identity provider did not return an email address");
  return { email: email.toLowerCase(), sub, name, picture };
}

/** Existing active members may return. New accounts require a single-use invite or a live invite link. */
export async function assertInviteAllowlist(
  profile: OidcProfile,
  inviteToken: string | null,
  inviteLinkToken: string | null = null,
): Promise<"member" | "invite" | "invite_link"> {
  const existing = await findUserByEmail(profile.email);
  if (existing) {
    if (existing.status !== "active") throw new Error("This account is suspended");
    return "member";
  }
  if (inviteToken) {
    const invite = await findValidInvite(profile.email, inviteToken);
    if (invite) return "invite";
  }
  if (inviteLinkToken) return "invite_link";
  throw new Error("An invite is required");
}
