import { dcrRegistrationEnabled } from "@cline/config";
import { DynamicRegistrationError, registerDynamicClient } from "@cline/db";
import { limitOAuthClient, oauthJson } from "@/lib/oauth-http";

export const dynamic = "force-dynamic";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type, authorization",
};

function json(body: unknown, status: number): Response {
  const response = oauthJson(body, status);
  for (const [key, value] of Object.entries(CORS)) response.headers.set(key, value);
  return response;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/** RFC 7591 dynamic client registration for MCP clients, gated by the "DCR registration" feature flag. */
export async function POST(request: Request) {
  if (!dcrRegistrationEnabled()) {
    return json({ error: "dcr_disabled", error_description: "Dynamic client registration is disabled." }, 403);
  }
  const limited = await limitOAuthClient("", request);
  if (limited) return limited;
  let body: Record<string, unknown>;
  try {
    const parsed = (await request.json()) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "invalid_client_metadata", error_description: "Request body must be a JSON object." }, 400);
  }
  const url = new URL(request.url);
  const parentClientId =
    text(body.parent_client_id) ?? text(body.software_id) ?? text(body.client_id) ?? text(url.searchParams.get("client_id")) ?? text(request.headers.get("x-cline-client-id"));
  try {
    const registered = await registerDynamicClient({
      parentClientId,
      clientName: text(body.client_name),
      redirectUris: body.redirect_uris,
      grantTypes: body.grant_types,
      responseTypes: body.response_types,
      tokenEndpointAuthMethod: text(body.token_endpoint_auth_method),
      scope: text(body.scope),
      clientUri: text(body.client_uri),
    });
    return json(registered, 201);
  } catch (error) {
    if (error instanceof DynamicRegistrationError) return json({ error: error.code, error_description: error.message }, error.status);
    return json({ error: "invalid_client_metadata", error_description: "Registration failed." }, 400);
  }
}
