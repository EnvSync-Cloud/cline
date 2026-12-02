export function parseBrowser(userAgent: string): string | null {
  const ua = userAgent;
  if (/Edg(?:e|A|iOS)?\//i.test(ua) || /\bEdge\//i.test(ua)) return "Edge";
  if (/\bOPR\/|\bOpera\//i.test(ua)) return "Opera";
  if (/\bBrave\//i.test(ua)) return "Brave";
  if (/\bArc\//i.test(ua)) return "Arc";
  if (/\bCriOS\/|\bChrome\/|\bChromium\//i.test(ua)) return "Chrome";
  if (/\bFxiOS\/|\bFirefox\//i.test(ua)) return "Firefox";
  if (/\bSafari\//i.test(ua) || (/\bAppleWebKit\//i.test(ua) && /iPhone|iPad|iPod/i.test(ua))) return "Safari";
  return null;
}

export function parseOs(userAgent: string): string | null {
  if (/Android/i.test(userAgent)) return "Android";
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "iOS";
  if (/CrOS/i.test(userAgent)) return "Chrome OS";
  if (/Mac OS X|Macintosh|macOS/i.test(userAgent)) return "macOS";
  if (/Windows(?: NT)?/i.test(userAgent)) return "Windows";
  if (/Linux/i.test(userAgent)) return "Linux";
  return null;
}

/** Linear-style label such as "Chrome on macOS". */
export function deviceLabel(userAgent: string): string {
  const trimmed = userAgent.trim();
  if (!trimmed) return "Unknown browser";
  const browser = parseBrowser(trimmed) ?? "Browser";
  const os = parseOs(trimmed);
  return os ? `${browser} on ${os}` : browser;
}

export function sessionDeviceTitle(device: { deviceLabel?: string | null; userAgent?: string | null }): string {
  const ua = device.userAgent?.trim() ?? "";
  if (ua) return deviceLabel(ua);
  const stored = device.deviceLabel?.trim() ?? "";
  if (stored && stored !== "Browser" && stored !== "Unknown browser") return stored;
  return "Unknown browser";
}

export type SessionDeviceInfo = {
  userAgent: string | null;
  ip: string | null;
  deviceLabel: string | null;
};

export function sessionDeviceFrom(headerStore: { get(name: string): string | null }): SessionDeviceInfo {
  const userAgent = headerStore.get("user-agent")?.trim() || "";
  const forwarded = headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const ip =
    forwarded ||
    headerStore.get("x-real-ip")?.trim() ||
    headerStore.get("cf-connecting-ip")?.trim() ||
    headerStore.get("x-client-ip")?.trim() ||
    "";
  return {
    userAgent: userAgent || null,
    ip: ip || null,
    deviceLabel: userAgent ? deviceLabel(userAgent) : null,
  };
}

export function clientIpFrom(headerStore: { get(name: string): string | null }): string {
  return sessionDeviceFrom(headerStore).ip ?? "";
}
