import { safeReturnTo, setGithubStateCookie } from "@/lib/github-connect";
import { getSession } from "@/lib/auth";
import { githubOAuthAuthorizeUrl, githubOAuthConfigured, newGithubStateNonce, signGithubState } from "@cline/integrations";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Any active member. Starts linking their personal GitHub account. */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login", request.url));
  if (!githubOAuthConfigured()) return NextResponse.json({ error: "GitHub OAuth is not configured. Set GITHUB_OAUTH_CLIENT_ID and GITHUB_OAUTH_CLIENT_SECRET." }, { status: 503 });
  const nonce = `${newGithubStateNonce()}~${Buffer.from(safeReturnTo(new URL(request.url).searchParams.get("returnTo"))).toString("base64url")}`;
  const response = NextResponse.redirect(githubOAuthAuthorizeUrl(signGithubState("oauth", session.user.id, nonce, 600)));
  return setGithubStateCookie(response, "oauth", nonce);
}
