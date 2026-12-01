import { authSecret, devAuthEnabled, getEnv, SESSION_COOKIE, SESSION_TTL_SECONDS, WS_TOKEN_TTL_SECONDS } from "@cline/config";
import { createSession, deleteSessionByToken, ensureDevUser, findUserBySessionToken } from "@cline/db";
import { generateSessionToken, signWsToken } from "@cline/helpers";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
  role: "admin" | "member";
};

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_TTL_SECONDS,
};

export async function getSession(): Promise<{ user: SessionUser } | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const found = await findUserBySessionToken(token);
  if (!found) return null;
  return {
    user: {
      id: found.user.id,
      email: found.user.email,
      name: found.user.name,
      role: found.user.role,
    },
  };
}

export async function setSessionCookie(userId: string) {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  await createSession(userId, token, expiresAt);
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions);
}

export async function clearSessionCookie() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (token) await deleteSessionByToken(token);
  (await cookies()).delete(SESSION_COOKIE);
}

export async function requireUser(): Promise<{ user: SessionUser }> {
  const session = await getSession();
  if (session) return session;
  if (devAuthEnabled()) redirect("/api/auth/dev");
  redirect("/login");
}

export async function issueWsToken(userId: string): Promise<string> {
  return signWsToken(userId, authSecret(getEnv()), WS_TOKEN_TTL_SECONDS);
}

export async function bootstrapDevSession() {
  if (!devAuthEnabled()) return null;
  const user = await ensureDevUser();
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  await createSession(user.id, token, expiresAt);
  return token;
}

export { cookieOptions };
