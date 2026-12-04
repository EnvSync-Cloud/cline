import {
  INVITE_COOKIE,
  INVITE_LINK_COOKIE,
  INVITE_TTL_SECONDS,
  OIDC_STATE_COOKIE,
  OIDC_VERIFIER_COOKIE,
  SESSION_COOKIE,
  devAuthEnabled,
  getEnv,
} from "@cline/config";
import { addUserToTeams, assertEmailDomainAllowed, consumeInvite, createInviteRecord, deleteSessionByToken, ensureDevUser, findInviteByToken, findUserByEmail, findUserBySessionToken, findValidInvite, getWorkspaceSettings, noteUsage, previewInviteLink, redeemInviteLink, upsertOidcUser } from "@cline/db";
import { captureServerEvent } from "@/lib/analytics/server";
import { issueSession } from "@/lib/auth";
import { generateInviteToken } from "@cline/helpers";
import { assertInviteAllowlist, beginOidcLogin, completeOidcLogin, getOidcConfig, recordAudit, sendInviteEmail, smtpConfigured } from "@cline/integrations";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function baseCookie(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

const RETURN_COOKIE = "cline_return_to";

function safeReturnPath(value: string | undefined | null): string | null {
  if (!value) return null;
  let decoded = value;
  if (!decoded.startsWith("/")) {
    try {
      decoded = decodeURIComponent(value);
    } catch {
      return null;
    }
  }
  const pathOnly = decoded.split("?")[0] ?? "";
  if (!pathOnly.startsWith("/oauth/") || pathOnly.startsWith("//") || pathOnly.includes("://") || decoded.includes("\\") || decoded.length > 1800) return null;
  return decoded;
}

function cookieValue(header: string, name: string): string | null {
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(`${name}=`)) continue;
    return trimmed.slice(name.length + 1);
  }
  return null;
}

function publicOrigin(request: Request): string {
  const requestUrl = new URL(request.url);
  const forwarded = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
  const host = forwarded.split(",")[0]?.trim() ?? "";
  const hostname = host.replace(/:\d+$/, "").replace(/^\[|\]$/g, "").toLowerCase();
  // 0.0.0.0 is the listen address, not a host the browser should be sent to.
  if (host && hostname !== "0.0.0.0") {
    const proto = (request.headers.get("x-forwarded-proto") ?? requestUrl.protocol.replace(":", "")).split(",")[0]?.trim();
    return `${proto}://${host}`;
  }
  return getEnv().APP_ORIGIN.replace(/\/$/, "");
}

function redirectTo(request: Request, pathname: string) {
  return NextResponse.redirect(new URL(pathname, publicOrigin(request)));
}

async function sessionUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const found = await findUserBySessionToken(token);
  return found?.user ?? null;
}

export async function GET(request: Request, context: { params: Promise<{ oidc: string[] }> }): Promise<NextResponse> {
  const { oidc } = await context.params;
  const segment = oidc[0] ?? "";
  if (segment === "dev") return devLogin(request);
  if (segment === "login") return startLogin();
  if (segment === "callback") return finishLogin(request);
  if (segment === "invite") return acceptInvite(request);
  if (segment === "logout") return logout(request);
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function POST(request: Request, context: { params: Promise<{ oidc: string[] }> }): Promise<NextResponse> {
  const { oidc } = await context.params;
  const segment = oidc[0] ?? "";
  if (segment === "logout") return logout(request);
  if (segment === "invites") return createInvite(request);
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}

async function devLogin(request: Request) {
  if (!devAuthEnabled()) return NextResponse.json({ error: "Development sign-in is disabled" }, { status: 404 });
  const user = await ensureDevUser();
  if (user.status !== "active") return redirectTo(request, "/suspended");
  const issued = await issueSession(user.id, request.headers);
  captureServerEvent(user.id, "auth_login", { method: "dev" });
  void noteUsage("logins", user.id).catch(() => undefined);
  const origin = publicOrigin(request);
  const referer = request.headers.get("referer");
  let nextPath = safeReturnPath(cookieValue(request.headers.get("cookie") ?? "", RETURN_COOKIE)) ?? "/";
  if (nextPath === "/" && referer) {
    const target = new URL(referer);
    if (target.origin === origin && !target.pathname.startsWith("/api/auth")) nextPath = `${target.pathname}${target.search}`;
  }
  const response = NextResponse.redirect(new URL(nextPath, origin));
  response.cookies.set(SESSION_COOKIE, issued.token, baseCookie(issued.maxAge));
  response.cookies.delete(RETURN_COOKIE);
  return response;
}

async function startLogin() {
  if (!getOidcConfig()) return NextResponse.json({ error: "OIDC is not configured" }, { status: 503 });
  const { url, state, codeVerifier } = await beginOidcLogin();
  const response = NextResponse.redirect(url);
  response.cookies.set(OIDC_STATE_COOKIE, state, baseCookie(600));
  response.cookies.set(OIDC_VERIFIER_COOKIE, codeVerifier, baseCookie(600));
  return response;
}

async function finishLogin(request: Request) {
  const jar = await cookies();
  const state = jar.get(OIDC_STATE_COOKIE)?.value;
  const verifier = jar.get(OIDC_VERIFIER_COOKIE)?.value;
  if (!state || !verifier) return redirectTo(request, "/login?error=state");
  try {
    const profile = await completeOidcLogin(new URL(request.url), { expectedState: state, pkceCodeVerifier: verifier });
    const env = getEnv();
    const inviteToken = jar.get(INVITE_COOKIE)?.value ?? null;
    const inviteLinkToken = jar.get(INVITE_LINK_COOKIE)?.value ?? null;
    const existing = await findUserByEmail(profile.email);
    if (existing && existing.status !== "active") return redirectTo(request, "/suspended");
    const bootstrap = env.BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    const isBootstrap = Boolean(bootstrap) && profile.email === bootstrap;
    const gate = isBootstrap ? "member" : await assertInviteAllowlist(profile, inviteToken, inviteLinkToken);
    const invite = gate === "invite" && inviteToken ? await findValidInvite(profile.email, inviteToken) : null;
    let linkRole: "admin" | "member" | undefined;
    let linkTeams: string[] = [];
    if (gate === "invite_link") {
      if (!inviteLinkToken) return redirectTo(request, "/login?error=invite");
      const preview = await previewInviteLink(inviteLinkToken);
      if (!preview.ok) return redirectTo(request, "/login?error=invite");
      linkRole = preview.role;
      linkTeams = preview.teamIds;
    }
    if (gate === "invite" || gate === "invite_link") await assertEmailDomainAllowed(profile.email);
    const user = await upsertOidcUser({
      email: profile.email,
      name: profile.name,
      avatarUrl: profile.picture,
      oidcSubject: profile.sub,
      role: isBootstrap ? "admin" : invite?.role ?? linkRole,
    });
    if (existing && existing.status !== "active") return redirectTo(request, "/suspended");
    if (user.status !== "active") return redirectTo(request, "/suspended");
    if (invite) {
      await consumeInvite(invite.id);
      await addUserToTeams(user.id, invite.teamIds ?? []);
      // The audit row is awaited. Discord and email must not delay the session cookie.
      await recordAudit({ actorId: user.id, action: "invite.accepted", entityType: "invite", entityId: invite.id, metadata: { email: profile.email } }, { background: true });
    }
    if (gate === "invite_link" && inviteLinkToken && !existing) {
      await redeemInviteLink(inviteLinkToken, user.id, profile.email);
      await addUserToTeams(user.id, linkTeams);
      await recordAudit({ actorId: user.id, action: "invite_link.redeemed", entityType: "invite_link", entityId: user.id, metadata: { email: profile.email } }, { background: true });
    }
    const issued = await issueSession(user.id, request.headers);
    await recordAudit({ actorId: user.id, action: "auth.login", entityType: "user", entityId: user.id, metadata: { email: user.email } }, { background: true });
    captureServerEvent(user.id, "auth_login", { method: "oidc" });
    void noteUsage("logins", user.id).catch(() => undefined);
    const nextPath = safeReturnPath(jar.get(RETURN_COOKIE)?.value) ?? "/";
    const response = redirectTo(request, nextPath);
    response.cookies.set(SESSION_COOKIE, issued.token, baseCookie(issued.maxAge));
    response.cookies.delete(OIDC_STATE_COOKIE);
    response.cookies.delete(OIDC_VERIFIER_COOKIE);
    response.cookies.delete(INVITE_COOKIE);
    response.cookies.delete(INVITE_LINK_COOKIE);
    response.cookies.delete(RETURN_COOKIE);
    return response;
  } catch (error) {
    console.error("[auth] callback failed", error instanceof Error ? error.message : error);
    return redirectTo(request, "/login?error=denied");
  }
}

async function acceptInvite(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const invite = token ? await findInviteByToken(token) : null;
  if (!invite) return redirectTo(request, "/login?error=invite");
  const response = redirectTo(request, "/api/auth/login");
  response.cookies.set(INVITE_COOKIE, token, baseCookie(INVITE_TTL_SECONDS));
  return response;
}

async function logout(request: Request) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (token) {
    const user = await sessionUser();
    await deleteSessionByToken(token);
    if (user) {
      await recordAudit({ actorId: user.id, action: "auth.logout", entityType: "user", entityId: user.id });
      captureServerEvent(user.id, "auth_logout", {});
    }
  }
  const response = redirectTo(request, "/login");
  response.cookies.delete(SESSION_COOKIE);
  return response;
}

async function createInvite(request: Request) {
  const actor = await sessionUser();
  if (!actor || actor.role !== "admin") return NextResponse.json({ error: "Only an admin can invite people" }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { email?: string } | null;
  const email = body?.email?.trim().toLowerCase() ?? "";
  if (!email.includes("@")) return NextResponse.json({ error: "A valid email is required" }, { status: 400 });
  const env = getEnv();
  if (!smtpConfigured() && env.NODE_ENV === "production") {
    return NextResponse.json({ error: "SMTP is not configured" }, { status: 503 });
  }
  const token = generateInviteToken();
  const inviteUrl = `${env.APP_ORIGIN}/api/auth/invite?token=${encodeURIComponent(token)}`;
  const settings = await getWorkspaceSettings();
  await createInviteRecord({
    email,
    rawToken: token,
    invitedBy: actor.id,
    expiresAt: new Date(Date.now() + INVITE_TTL_SECONDS * 1000),
  });
  let emailed = false;
  if (smtpConfigured()) {
    try {
      await sendInviteEmail(email, inviteUrl, settings.name);
      emailed = true;
    } catch (error) {
      console.error("[invite] smtp failed", error instanceof Error ? error.message : error);
    }
  } else if (env.NODE_ENV === "production") {
    return NextResponse.json({ error: "SMTP is not configured" }, { status: 503 });
  }
  await recordAudit({ actorId: actor.id, action: "invite.created", entityType: "invite", entityId: email, metadata: { emailed } });
  return NextResponse.json({ emailed, inviteUrl: emailed ? undefined : inviteUrl });
}
