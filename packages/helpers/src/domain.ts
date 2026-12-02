/** Lower-case a domain and strip a leading @ or trailing dot. */
export function normalizeDomain(value: string): string {
  return value.trim().toLowerCase().replace(/^@+/, "").replace(/\.+$/, "");
}

/** Exact domain match. An empty allow-list allows every address. */
export function emailAllowed(email: string, domains: string[]): boolean {
  if (domains.length === 0) return true;
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  if (!domain || domain.includes("@")) return false;
  const allowed = new Set(domains.map(normalizeDomain).filter(Boolean));
  return allowed.has(domain);
}
