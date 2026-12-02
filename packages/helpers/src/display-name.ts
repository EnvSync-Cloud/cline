import type { DisplayNameMode } from "@cline/config";

export function formatDisplayName(user: { name?: string | null; email?: string | null }, mode: DisplayNameMode): string {
  const name = user.name?.trim() ?? "";
  const email = user.email?.trim() ?? "";
  if (mode === "first") {
    const first = name.split(/\s+/).filter(Boolean)[0];
    if (first) return first;
    const local = email.split("@")[0]?.trim();
    return local || "Unknown";
  }
  return name || email || "Unknown";
}