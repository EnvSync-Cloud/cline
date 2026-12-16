import { isIP } from "node:net";
import { assertRedirectUris, parseScopeParam } from "./scopes.js";

/** User-token scopes a URL client may hold. `admin` and `app:*` stay off the document ceiling. */
export const CIMD_TOKEN_SCOPES = ["read", "write", "issues:create", "comments:create"] as const;

const CIMD_SCOPE_SET = new Set<string>(CIMD_TOKEN_SCOPES);
const CIMD_GRANTS = new Set(["authorization_code", "refresh_token"]);
const CIMD_CACHE_MAX_SECONDS = 60 * 60 * 24;
const CIMD_CACHE_DEFAULT_SECONDS = 5 * 60;

export class CimdDocumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CimdDocumentError";
  }
}

export type CimdDocument = {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  scopes: string[];
  clientUri: string;
};

export type OAuthClientAuthInput = {
  enabled: boolean;
  method: string;
  hasSecretHash: boolean;
  presentedSecret: string;
  secretMatches: boolean;
  /** Authorization-code and refresh may accept a public (`none`) client. Other endpoints pass false. */
  allowPublic: boolean;
};

/**
 * Confidential clients need a matching secret. Public CIMD clients need an empty secret and no stored hash.
 * Returns false for a missing, disabled, or inconsistent row.
 */
export function oauthClientAuthenticated(input: OAuthClientAuthInput): boolean {
  if (!input.enabled) return false;
  if (input.method === "none") {
    if (!input.allowPublic || input.hasSecretHash) return false;
    return input.presentedSecret.length === 0;
  }
  if (!input.hasSecretHash) return false;
  return input.secretMatches;
}

export function cimdHostnameBlocked(host: string): boolean {
  const name = host.toLowerCase().replace(/\.$/, "");
  if (name === "localhost" || name === "0.0.0.0" || name === "metadata.google.internal") return true;
  if (name.endsWith(".localhost") || name.endsWith(".local") || name.endsWith(".internal")) return true;
  if (name.endsWith(".metadata.google.internal")) return true;
  return false;
}

/**
 * The client_id of a CIMD client is the document URL, already in canonical form.
 * Returns that URL, or null when the string is not a CIMD client id.
 */
export function canonicalCimdClientId(value: string): string | null {
  if (!value || value.length > 512 || value !== value.trim()) return null;
  if (value.includes("?") || value.includes("#") || value.includes("\\")) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.href !== value || url.protocol !== "https:") return null;
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.pathname === "/" || url.pathname === "") return null;
  if (url.port === "0") return null;
  const host = url.hostname.toLowerCase();
  if (!host || host.includes(":") || isIP(host) !== 0) return null;
  if (cimdHostnameBlocked(host)) return null;
  return value;
}

function httpsClientUri(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new CimdDocumentError("client_uri must be an https URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) {
    throw new CimdDocumentError("client_uri must be an https URL.");
  }
  return url.href.slice(0, 300);
}

function scopeCeiling(scope: unknown): string[] {
  if (scope === undefined || scope === "") return [...CIMD_TOKEN_SCOPES];
  if (typeof scope !== "string") return ["read"];
  const next = parseScopeParam(scope).filter((item) => CIMD_SCOPE_SET.has(item));
  return next.length > 0 ? next : ["read"];
}

/** Validate a fetched Client ID Metadata Document against the URL that was requested. */
export function parseCimdDocument(body: unknown, expectedClientId: string): CimdDocument {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new CimdDocumentError("Client metadata document must be a JSON object.");
  }
  const doc = body as Record<string, unknown>;
  if (typeof doc.client_id !== "string" || doc.client_id !== expectedClientId) {
    throw new CimdDocumentError("client_id does not match the document URL.");
  }
  if (typeof doc.client_name !== "string") throw new CimdDocumentError("client_name must be 1–80 characters.");
  const clientName = doc.client_name.trim();
  if (!clientName || clientName.length > 80) throw new CimdDocumentError("client_name must be 1–80 characters.");
  if (!Array.isArray(doc.redirect_uris) || doc.redirect_uris.some((uri) => typeof uri !== "string")) {
    throw new CimdDocumentError("redirect_uris must be an array of strings.");
  }
  let redirectUris: string[];
  try {
    redirectUris = assertRedirectUris(doc.redirect_uris as string[]);
  } catch (error) {
    throw new CimdDocumentError(error instanceof Error ? error.message : "Invalid redirect_uris.");
  }
  if (doc.token_endpoint_auth_method !== undefined && doc.token_endpoint_auth_method !== "none") {
    throw new CimdDocumentError("token_endpoint_auth_method must be none.");
  }
  if (doc.grant_types !== undefined) {
    if (!Array.isArray(doc.grant_types) || doc.grant_types.length === 0 || doc.grant_types.some((grant) => typeof grant !== "string" || !CIMD_GRANTS.has(grant))) {
      throw new CimdDocumentError("grant_types may only include authorization_code and refresh_token.");
    }
  }
  if (doc.response_types !== undefined) {
    if (!Array.isArray(doc.response_types) || doc.response_types.length === 0 || doc.response_types.some((type) => type !== "code")) {
      throw new CimdDocumentError("response_types may only include code.");
    }
  }
  let clientUri = "";
  if (doc.client_uri !== undefined && doc.client_uri !== "") clientUri = httpsClientUri(String(doc.client_uri));
  return {
    clientId: expectedClientId,
    clientName,
    redirectUris,
    scopes: scopeCeiling(doc.scope),
    clientUri,
  };
}

/** Cache-Control max-age, else Expires, else 5 minutes. no-store and no-cache are not stored. Hard cap is 24 hours. */
export function cimdCacheTtlSeconds(cacheControl: string | null | undefined, expires: string | null | undefined, now = Date.now()): number {
  const control = cacheControl ?? "";
  const lower = control.toLowerCase();
  if (lower.includes("no-store") || lower.includes("no-cache")) return 0;
  const match = /(?:^|,)\s*max-age=(\d+)/i.exec(control);
  if (match?.[1]) return Math.min(CIMD_CACHE_MAX_SECONDS, Number(match[1]));
  if (expires) {
    const at = Date.parse(expires);
    if (Number.isFinite(at)) {
      const seconds = Math.floor((at - now) / 1000);
      return seconds <= 0 ? 0 : Math.min(CIMD_CACHE_MAX_SECONDS, seconds);
    }
  }
  return CIMD_CACHE_DEFAULT_SECONDS;
}
