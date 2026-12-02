import { authenticateRequest, type ApiAuth } from "@/lib/api-auth";

const READ_SCOPES = new Set(["read", "write", "admin"]);

/** Session, or a personal/OAuth token that can read. Agents and suspended users are rejected. */
export async function requireAnalyticsReader(request: Request): Promise<ApiAuth | Response> {
  const auth = await authenticateRequest(request);
  if (!auth || auth.user.status !== "active") return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (auth.isAgent || auth.actorType === "app") return Response.json({ error: "Analytics is limited to members." }, { status: 403 });
  if (auth.user.role !== "admin" && auth.user.role !== "member") return Response.json({ error: "Analytics is limited to members." }, { status: 403 });
  if (auth.scopes != null && !auth.scopes.some((scope) => READ_SCOPES.has(scope))) {
    return Response.json({ error: "This key cannot read analytics." }, { status: 403 });
  }
  return auth;
}

export function isAnalyticsResponse(value: ApiAuth | Response): value is Response {
  return value instanceof Response;
}
