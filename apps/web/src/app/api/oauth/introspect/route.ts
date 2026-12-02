import { introspectOAuthToken } from "@cline/db";
import { clientCredentials, limitOAuthClient, oauthErrorResponse, oauthJson, readOAuthParams } from "@/lib/oauth-http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const params = await readOAuthParams(request);
    const { clientId, clientSecret } = clientCredentials(request, params);
    const limited = await limitOAuthClient(clientId, request);
    if (limited) return limited;
    const body = await introspectOAuthToken({ clientId, clientSecret, token: params.get("token") ?? "" });
    return oauthJson(body);
  } catch (error) {
    return oauthErrorResponse(error);
  }
}
