import { getRedis } from "@cline/cache";
import { OAuthFlowError } from "@cline/db";
import { takeRateLimit, type RateLimitStore } from "@cline/helpers";

export async function readOAuthParams(request: Request): Promise<URLSearchParams> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    let json: unknown;
    try {
      json = await request.json();
    } catch {
      throw new OAuthFlowError("invalid_request", "Request body must be form or JSON.", false, 400);
    }
    if (!json || typeof json !== "object" || Array.isArray(json)) {
      throw new OAuthFlowError("invalid_request", "Request body must be an object.", false, 400);
    }
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(json)) {
      if (typeof value === "string") params.set(key, value);
    }
    return params;
  }
  return new URLSearchParams(await request.text());
}

export function clientCredentials(request: Request, params: URLSearchParams): { clientId: string; clientSecret: string } {
  const header = request.headers.get("authorization") ?? "";
  if (header.toLowerCase().startsWith("basic ")) {
    const decoded = Buffer.from(header.slice(6).trim(), "base64").toString("utf8");
    const split = decoded.indexOf(":");
    if (split >= 0) {
      return { clientId: decodeURIComponent(decoded.slice(0, split)), clientSecret: decodeURIComponent(decoded.slice(split + 1)) };
    }
  }
  return { clientId: params.get("client_id") ?? "", clientSecret: params.get("client_secret") ?? "" };
}

export function oauthJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

export function oauthErrorResponse(error: unknown): Response {
  if (error instanceof OAuthFlowError) return oauthJson({ error: error.oauthError, error_description: error.message }, error.status);
  return oauthJson({ error: "invalid_request", error_description: "Request failed." }, 400);
}

export async function limitOAuthClient(clientId: string, request: Request): Promise<Response | null> {
  let store: RateLimitStore | null = null;
  try {
    store = await getRedis();
  } catch {
    store = null;
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = clientId ? `oauth:${clientId}` : `oauth:ip:${ip}`;
  const limit = await takeRateLimit({ key, limit: 30, windowSeconds: 60, store });
  if (limit.allowed) return null;
  return oauthJson({ error: "temporarily_unavailable", error_description: "Too many requests." }, 429);
}
