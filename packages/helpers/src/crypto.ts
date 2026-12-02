import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { authSecret } from "@cline/config";

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function hashToken(token: string): string {
  return sha256Hex(token);
}

export function hmacSha256Hex(payload: string | Buffer, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

export function verifyHmacSha256(payload: string | Buffer, signature: string | null | undefined, secret: string): boolean {
  if (!signature || !secret) return false;
  const normalized = signature.startsWith("sha256=") ? signature : `sha256=${signature}`;
  const expected = `sha256=${hmacSha256Hex(payload, secret)}`;
  const left = Buffer.from(expected);
  const right = Buffer.from(normalized);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function generateInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Personal API key. The raw token is shown once. Only `hash` is stored. */
export function generateApiKey(): { token: string; prefix: string; hash: string } {
  const prefix = randomBytes(4).toString("hex");
  const secret = randomBytes(32).toString("base64url");
  const token = `cln_pat_${prefix}_${secret}`;
  return { token, prefix, hash: hashToken(token) };
}

const PKCE_VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;

/** S256 challenge, base64url without padding. */
export function pkceS256(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function verifyPkceS256(verifier: string, challenge: string): boolean {
  if (!PKCE_VERIFIER.test(verifier) || !challenge) return false;
  return constantTimeEqual(pkceS256(verifier), challenge);
}

/** Compare two strings without leaking length. Hashes both sides first. */
export function constantTimeEqual(left: string, right: string): boolean {
  const a = createHash("sha256").update(left).digest();
  const b = createHash("sha256").update(right).digest();
  return timingSafeEqual(a, b);
}

function secretKey(): Buffer {
  return createHash("sha256").update(authSecret()).digest();
}

/** AES-256-GCM payload: iv.tag.ciphertext, keyed from AUTH_SECRET. */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptSecret(payload: string): string {
  const [ivPart, tagPart, dataPart] = payload.split(".");
  if (!ivPart || !tagPart || !dataPart) throw new Error("Invalid secret payload");
  const decipher = createDecipheriv("aes-256-gcm", secretKey(), Buffer.from(ivPart, "base64url"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(dataPart, "base64url")), decipher.final()]).toString("utf8");
}

type WsClaims = { sub: string; exp: number };

export function signWsToken(userId: string, secret: string, ttlSeconds: number): string {
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + ttlSeconds } satisfies WsClaims)).toString("base64url");
  const signature = hmacSha256Hex(payload, secret);
  return `${payload}.${signature}`;
}

export function verifyWsToken(token: string | null | undefined, secret: string): { sub: string } | null {
  if (!token || !secret) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = hmacSha256Hex(payload, secret);
  const left = Buffer.from(expected);
  const right = Buffer.from(signature);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<WsClaims>;
    if (typeof claims.sub !== "string" || typeof claims.exp !== "number") return null;
    if (claims.exp < Math.floor(Date.now() / 1000)) return null;
    return { sub: claims.sub };
  } catch {
    return null;
  }
}
