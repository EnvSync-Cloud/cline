import { SESSION_COOKIE } from "@cline/config";
import type { UserStatus } from "@cline/config";
import { authenticateOAuthAccessToken, authenticatePersonalApiKey, findUserBySessionToken } from "@cline/db";
import { cookies } from "next/headers";
import { clientIpFrom } from "./session-device";
import type { SessionUser } from "./auth";

export type ApiAuth = {
  user: SessionUser;
  via: "session" | "pat" | "oauth";
  scopes: string[] | null;
  apiKeyId: string | null;
  sessionId: string | null;
  appId: string | null;
  authorizationId: string | null;
  actorType: "user" | "app";
  isAgent: boolean;
};

function toUser(user: { id: string; email: string; name: string | null; role: "admin" | "member"; status: UserStatus }): SessionUser {
  return { id: user.id, email: user.email, name: user.name, role: user.role, status: user.status };
}

/** Session cookie, `Bearer cln_pat_…`, or `Bearer cln_oat_…`. A bad bearer does not fall through to the cookie. */
export async function authenticateRequest(request: Request): Promise<ApiAuth | null> {
  const header = request.headers.get("authorization") ?? "";
  const bearer = header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
  if (bearer) {
    if (bearer.startsWith("cln_oat_")) {
      const found = await authenticateOAuthAccessToken(bearer);
      if (!found) return null;
      return {
        user: toUser(found.user),
        via: "oauth",
        scopes: found.scopes,
        apiKeyId: null,
        sessionId: null,
        appId: found.appId,
        authorizationId: found.authorizationId,
        actorType: found.actor,
        isAgent: found.isAgent,
      };
    }
    if (!bearer.startsWith("cln_pat_")) return null;
    const found = await authenticatePersonalApiKey(bearer, clientIpFrom(request.headers));
    if (!found || found.user.status !== "active") return null;
    if (found.user.role !== "admin" && found.user.role !== "member") return null;
    return { user: toUser(found.user), via: "pat", scopes: found.scopes, apiKeyId: found.keyId, sessionId: null, appId: null, authorizationId: null, actorType: "user", isAgent: false };
  }
  let token: string | undefined;
  try {
    token = (await cookies()).get(SESSION_COOKIE)?.value;
  } catch {
    token = undefined;
  }
  if (!token) return null;
  const session = await findUserBySessionToken(token);
  if (!session || session.user.status !== "active") return null;
  if (session.user.role !== "admin" && session.user.role !== "member") return null;
  return { user: toUser(session.user), via: "session", scopes: null, apiKeyId: null, sessionId: session.sessionId, appId: null, authorizationId: null, actorType: "user", isAgent: false };
}
