import { authSecret, devAuthEnabled, getEnv, SESSION_COOKIE, SESSION_TTL_SECONDS, WS_TOKEN_TTL_SECONDS } from "@cline/config";
import type { UserStatus } from "@cline/config";
import { backfillSessionDevice, createSession, effectiveSessionTtlSeconds, findUserBySessionToken, touchLastSeen } from "@cline/db";
import { generateSessionToken, signWsToken } from "@cline/helpers";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { sessionDeviceFrom } from "./session-device";

export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
  role: "admin" | "member";
  status: UserStatus;
};

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_TTL_SECONDS,
};

function toSessionUser(user: { id: string; email: string; name: string | null; role: "admin" | "member"; status: UserStatus }): SessionUser {
  return { id: user.id, email: user.email, name: user.name, role: user.role, status: user.status };
}

/** Returns the signed-in account even when access is suspended or removed. */
export async function getAccountSession(): Promise<{ user: SessionUser; sessionId: string } | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const found = await findUserBySessionToken(token);
  if (!found) return null;
  if (found.user.status === "active") void touchLastSeen(found.user.id).catch(() => undefined);
  if (!found.userAgent || !found.ip || !found.deviceLabel) {
    try {
      const device = sessionDeviceFrom(await headers());
      if (device.userAgent || device.ip) await backfillSessionDevice(found.sessionId, device);
    } catch (error) {
      console.error("[auth] session device backfill failed", error instanceof Error ? error.message : error);
    }
  }
  return { user: toSessionUser(found.user), sessionId: found.sessionId };
}

export async function getSession(): Promise<{ user: SessionUser } | null> {
  const session = await getAccountSession();
  if (!session || session.user.status !== "active") return null;
  return session;
}

export async function issueSession(userId: string, headerStore: { get(name: string): string | null }) {
  const maxAge = await effectiveSessionTtlSeconds();
  const token = generateSessionToken();
  await createSession(userId, token, new Date(Date.now() + maxAge * 1000), sessionDeviceFrom(headerStore));
  return { token, maxAge };
}

export async function requireUser(): Promise<{ user: SessionUser }> {
  const session = await getAccountSession();
  if (session?.user.status && session.user.status !== "active") redirect("/suspended");
  if (session) return session;
  if (devAuthEnabled()) redirect("/api/auth/dev");
  redirect("/login");
}

export async function issueWsToken(userId: string): Promise<string> {
  return signWsToken(userId, authSecret(getEnv()), WS_TOKEN_TTL_SECONDS);
}

export { cookieOptions };
