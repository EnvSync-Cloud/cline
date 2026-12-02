import { backToGithubSettings, clearGithubStateCookie, readGithubStateCookie, safeReturnTo } from "@/lib/github-connect";
import { getSession } from "@/lib/auth";
import { exchangeGithubOAuthCode, fetchGithubProfile, linkGithubAccount, readGithubState, recordAudit } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const nonce = readGithubStateCookie(request, "oauth");
  // Errors return to the page that started the flow (Connected accounts or the GitHub integration page).
  const returnTo = safeReturnTo(Buffer.from(nonce?.split("~")[1] ?? "", "base64url").toString("utf8"));
  const userId = readGithubState("oauth", url.searchParams.get("state"), nonce);
  const session = await getSession();
  if (!userId || !session || session.user.id !== userId) return backToGithubSettings(request, "oauth_state_invalid", "oauth", returnTo);
  if (url.searchParams.get("error")) return backToGithubSettings(request, "oauth_denied", "oauth", returnTo);
  const code = url.searchParams.get("code");
  if (!code) return backToGithubSettings(request, "oauth_missing_code", "oauth", returnTo);
  try {
    const tokens = await exchangeGithubOAuthCode(code);
    const profile = await fetchGithubProfile(tokens.accessToken);
    // linkGithubAccount encrypts the access and refresh tokens before storing them.
    await linkGithubAccount(userId, profile.login, tokens.accessToken, {
      githubUserId: profile.id,
      name: profile.name,
      avatarUrl: profile.avatarUrl,
      email: profile.email,
      refreshToken: tokens.refreshToken,
      tokenExpiresAt: tokens.expiresAt,
      scopes: tokens.scopes,
    });
    await recordAudit({ actorId: userId, action: "github.account_linked", entityType: "user", entityId: userId, metadata: { login: profile.login, via: "oauth" } });
    const target = new URL(returnTo, request.url);
    target.searchParams.set("github", "oauth_linked");
    const response = NextResponse.redirect(target);
    clearGithubStateCookie(response, "oauth");
    return response;
  } catch (error) {
    console.error("[github-oauth] callback failed", error instanceof Error ? error.message : "failed");
    return backToGithubSettings(request, "oauth_failed", "oauth", returnTo);
  }
}
