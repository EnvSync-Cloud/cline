import { AGENT_TOKEN_SCOPES, OAUTH_APP_CAPABILITIES, OAUTH_SCOPES, OAUTH_TOKEN_SCOPES } from "@cline/config";

const TOKEN_SCOPE_SET = new Set<string>(OAUTH_TOKEN_SCOPES);
const CAPABILITY_SET = new Set<string>(OAUTH_APP_CAPABILITIES);
const KNOWN_SCOPE_SET = new Set<string>(OAUTH_SCOPES);
const TERMINAL_STATES = new Set(["done", "canceled", "cancelled", "completed"]);

export type ApiNeed = "read" | "write" | "issues:create" | "comments:create" | "admin";

/** Null scopes are an interactive session (unrestricted). Admin covers every token scope. */
export function allowsScope(granted: readonly string[] | null | undefined, required: ApiNeed): boolean {
  if (granted == null) return true;
  if (granted.includes("admin")) return true;
  if (required === "read") return granted.some((scope) => scope === "read" || scope === "write" || scope === "issues:create" || scope === "comments:create");
  if (required === "comments:create") return granted.includes("comments:create") || granted.includes("write");
  if (required === "issues:create") return granted.includes("issues:create") || granted.includes("write");
  if (required === "write") return granted.includes("write");
  return false;
}

export function parseScopeParam(value: string | null | undefined): string[] {
  if (!value) return [];
  const scopes: string[] = [];
  for (const part of value.split(/[\s,]+/)) {
    const scope = part.trim();
    if (!scope || scopes.includes(scope)) continue;
    scopes.push(scope);
  }
  return scopes;
}

export function assertRedirectUris(uris: string[]): string[] {
  const unique = [...new Set(uris.map((uri) => uri.trim()).filter(Boolean))];
  if (unique.length < 1 || unique.length > 10) throw new Error("Register between 1 and 10 redirect URIs.");
  for (const uri of unique) {
    if (uri.length > 500) throw new Error("Redirect URI is too long.");
    let url: URL;
    try {
      url = new URL(uri);
    } catch {
      throw new Error("Redirect URI must be an absolute URL.");
    }
    if (url.username || url.password) throw new Error("Redirect URI cannot include user info.");
    if (url.hash || uri.includes("#")) throw new Error("Redirect URI cannot include a fragment.");
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
      throw new Error("Redirect URI must be https, or http on localhost.");
    }
  }
  return unique;
}

/** Byte-for-byte match. No wildcard, no trailing-slash normalization. */
export function redirectUriAllowed(registered: readonly string[], requested: string): boolean {
  return registered.some((uri) => uri === requested);
}

export function defaultTokenScopes(isAgent: boolean, registered: readonly string[]): string[] {
  const ceiling = isAgent ? AGENT_TOKEN_SCOPES : OAUTH_TOKEN_SCOPES;
  return ceiling.filter((scope) => registered.includes(scope));
}

/** Drops app capabilities from the token. Rejects anything the app did not register or the caller may not hold. */
export function grantTokenScopes(isAgent: boolean, requested: string[], registered: readonly string[]): { ok: true; scopes: string[] } | { ok: false; scope: string } {
  const allowed = new Set(registered);
  const ceiling = new Set<string>(isAgent ? AGENT_TOKEN_SCOPES : OAUTH_TOKEN_SCOPES);
  const scopes: string[] = [];
  for (const scope of requested) {
    if (!KNOWN_SCOPE_SET.has(scope) || !allowed.has(scope)) return { ok: false, scope };
    if (CAPABILITY_SET.has(scope)) continue;
    if (!TOKEN_SCOPE_SET.has(scope) || !ceiling.has(scope)) return { ok: false, scope };
    scopes.push(scope);
  }
  if (scopes.length === 0) return { ok: false, scope: requested[0] ?? "read" };
  return { ok: true, scopes };
}

export function isTerminalState(state: string): boolean {
  return TERMINAL_STATES.has(state.trim().toLowerCase());
}

/** Agents may only move an issue to a non-terminal state, and only with `write`. */
export function agentPatchError(scopes: readonly string[] | null | undefined, patch: Record<string, unknown>): string | null {
  const keys = Object.keys(patch).filter((key) => patch[key] !== undefined);
  if (keys.length === 0) return "Nothing to update.";
  if (keys.some((key) => key !== "state")) return "Agents cannot change that field.";
  if (typeof patch.state !== "string" || isTerminalState(patch.state)) return "Agents cannot complete or cancel an issue.";
  if (!allowsScope(scopes, "write")) return "This token cannot change issue state.";
  return null;
}

export function mentionedAppIds(body: string, apps: { id: string; name: string }[]): string[] {
  const ordered = [...apps].filter((app) => app.name.trim()).sort((left, right) => right.name.length - left.name.length);
  const hits: string[] = [];
  // Longest names first, and a matched mention is removed so "@Bot Pro" does not also ping "Bot".
  let remaining = body;
  for (const app of ordered) {
    const source = `(^|\\s)@${escapeRegex(app.name)}(?=$|\\s|[.,!?;:])`;
    if (!new RegExp(source, "i").test(remaining)) continue;
    hits.push(app.id);
    remaining = remaining.replace(new RegExp(source, "gi"), "$1");
  }
  return hits;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}