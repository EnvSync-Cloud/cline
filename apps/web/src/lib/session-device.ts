export function deviceLabel(userAgent: string): string {
  const os = /iPhone/.test(userAgent) ? "iPhone" : /iPad/.test(userAgent) ? "iPad" : /Android/.test(userAgent) ? "Android" : /Mac OS X/.test(userAgent) ? "Mac" : /Windows/.test(userAgent) ? "Windows" : /Linux/.test(userAgent) ? "Linux" : "Device";
  const browser = /Edg\//.test(userAgent) ? "Edge" : /Chrome\//.test(userAgent) ? "Chrome" : /Firefox\//.test(userAgent) ? "Firefox" : /Safari\//.test(userAgent) ? "Safari" : "Browser";
  return `${browser} on ${os}`;
}

export function sessionDeviceFrom(headerStore: { get(name: string): string | null }) {
  const userAgent = headerStore.get("user-agent") ?? "";
  const forwarded = headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const ip = forwarded || headerStore.get("x-real-ip") || "";
  return { userAgent: userAgent || null, ip: ip || null, deviceLabel: userAgent ? deviceLabel(userAgent) : "Browser" };
}

export function clientIpFrom(headerStore: { get(name: string): string | null }): string {
  const forwarded = headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  return forwarded || headerStore.get("x-real-ip") || "";
}
