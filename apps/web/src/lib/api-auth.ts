import { SESSION_COOKIE } from "@cline/config";
import type { UserStatus } from "@cline/config";
import { authenticatePersonalApiKey, findUserBySessionToken } from "@cline/db";
import { cookies } from "next/headers";
import { clientIpFrom } from "./session-device";
import type { SessionUser } from "./auth";

export type ApiAuth = {
  user: SessionUser;
  via: "session" | "pat";
  scopes: string[] | null;
  apiKeyId: string | null;
  sessionId: string | null;
};

function toUser(user: { id: string; email: string; name: string | null; role: "admin" | "member"; status: UserStatus }): SessionUser {
  return { id: user.id, email: user.email, name: user.name, role: user.role, status: user.status };
}

/** Session cookie, or `Authorization: Bearer cln_pat_…`. OAuth tokens arrive in Phase 7. */
export async function authenticateRequest(request: Request): Promise<ApiAuth | null> {
  const header = request.headers.get("authorization") ?? "";
  const bearer = header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
  if (bearer) {
    if (!bearer.startsWith("cln_pat_")) return null;
    const found = await authenticatePersonalApiKey(bearer, clientIpFrom(request.headers));
    if (!found || found.user.status !== "active") return null;
    if (found.user.role !== "admin" && found.user.role !== "member") return null;
    return { user: toUser(found.user), via: "pat", scopes: found.scopes, apiKeyId: found.keyId, sessionId: null };
  }
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await findUserBySessionToken(token);
  if (!session || session.user.status !== "active") return null;
  if (session.user.role !== "admin" && session.user.role !== "member") return null;
  return { user: toUser(session.user), via: "session", scopes: null, apiKeyId: null, sessionId: session.sessionId };
}
