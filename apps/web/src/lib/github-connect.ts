import { GITHUB_STATE_COOKIE, type GithubStateKind } from "@cline/integrations";
import { NextResponse } from "next/server";

export const GITHUB_SETTINGS_PATH = "/settings/integrations/github";

const stateCookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/api/integrations/github",
  maxAge: 3600,
};

/** Redirect back to the GitHub settings page with `?github=<result>`. */
export function backToGithubSettings(request: Request, result: string, clearState?: GithubStateKind, path: string = GITHUB_SETTINGS_PATH) {
  const target = new URL(safeReturnTo(path), request.url);
  target.searchParams.set("github", result);
  const response = NextResponse.redirect(target);
  if (clearState) clearGithubStateCookie(response, clearState);
  return response;
}

export function clearGithubStateCookie(response: NextResponse, kind: GithubStateKind) {
  response.cookies.set(GITHUB_STATE_COOKIE[kind], "", { ...stateCookie, maxAge: 0 });
  return response;
}

export function setGithubStateCookie(response: NextResponse, kind: GithubStateKind, nonce: string) {
  response.cookies.set(GITHUB_STATE_COOKIE[kind], nonce, stateCookie);
  return response;
}

export function readGithubStateCookie(request: Request, kind: GithubStateKind): string | null {
  const header = request.headers.get("cookie") ?? "";
  const name = GITHUB_STATE_COOKIE[kind];
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      const raw = rest.join("=");
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/'/g, "&#39;");
}

/** Only same-origin relative paths are allowed as a post-link destination. */
export function safeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return GITHUB_SETTINGS_PATH;
  return value.slice(0, 200);
}
