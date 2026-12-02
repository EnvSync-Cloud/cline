import { constantTimeEqual, hmacSha256Hex } from "./crypto.js";

/** `Cline-Signature: t=<unix>,v1=<hex hmac of "{t}.{body}">`. */
export function signClineWebhook(secret: string, body: string, timestamp = Math.floor(Date.now() / 1000)): string {
  const mac = hmacSha256Hex(`${timestamp}.${body}`, secret);
  return `t=${timestamp},v1=${mac}`;
}

export function verifyClineWebhook(secret: string, header: string | null | undefined, body: string, toleranceSeconds = 300, now = Math.floor(Date.now() / 1000)): boolean {
  if (!secret || !header) return false;
  let timestamp = "";
  let signature = "";
  for (const part of header.split(",")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key === "t") timestamp = value;
    if (key === "v1") signature = value;
  }
  const issued = Number(timestamp);
  if (!Number.isFinite(issued) || !signature) return false;
  if (Math.abs(now - issued) > toleranceSeconds) return false;
  const expected = hmacSha256Hex(`${issued}.${body}`, secret);
  return constantTimeEqual(expected, signature);
}