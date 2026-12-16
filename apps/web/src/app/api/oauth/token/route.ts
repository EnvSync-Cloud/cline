import { exchangeAuthorizationCode, issueClientCredentialsToken, refreshOAuthToken } from "@cline/db";
import { refreshCimdClientForToken } from "@/lib/cimd";
import { clientCredentials, limitOAuthClient, oauthErrorResponse, oauthJson, readOAuthParams } from "@/lib/oauth-http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const params = await readOAuthParams(request);
    const { clientId, clientSecret } = clientCredentials(request, params);
    const limited = await limitOAuthClient(clientId, request);
    if (limited) return limited;
    const grant = params.get("grant_type") ?? "";
    if (grant === "authorization_code" || grant === "refresh_token") await refreshCimdClientForToken(clientId);
    if (grant === "authorization_code") {
      const token = await exchangeAuthorizationCode({
        clientId,
        clientSecret,
        code: params.get("code") ?? "",
        redirectUri: params.get("redirect_uri") ?? "",
        codeVerifier: params.get("code_verifier") ?? "",
      });
      return oauthJson(token);
    }
    if (grant === "refresh_token") {
      const token = await refreshOAuthToken({
        clientId,
        clientSecret,
        refreshToken: params.get("refresh_token") ?? "",
        scope: params.get("scope") ?? undefined,
      });
      return oauthJson(token);
    }
    if (grant === "client_credentials") {
      const token = await issueClientCredentialsToken({ clientId, clientSecret, scope: params.get("scope") ?? undefined });
      return oauthJson(token);
    }
    return oauthJson({ error: "unsupported_grant_type", error_description: "Unsupported grant_type." }, 400);
  } catch (error) {
    return oauthErrorResponse(error);
  }
}
