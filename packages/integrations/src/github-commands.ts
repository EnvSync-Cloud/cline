import { GITHUB_COMMAND_MARKER, CLINE_LINK_MARKER_PREFIX } from "@cline/config/constants";

export type GithubCommand =
  | { name: "link"; ref: string }
  | { name: "unlink"; ref: string }
  | { name: "status" }
  | { name: "release"; version: string }
  | { name: "relate"; ref: string; relation: "related" | "blocks" | "blocked_by" | "duplicate" }
  | { name: "docs" }
  | { name: "ask"; prompt: string }
  | { name: "help" }
  | { name: "usage"; text: string };

export const GITHUB_COMMAND_HELP = [
  "Cline commands:",
  "/link CLN-123 — attach this pull request or issue. A Cline issue URL works too.",
  "/unlink CLN-123 — remove that link.",
  "/status — state, assignee, cycle, and release for the linked issues.",
  "/release 1.4 — add the linked issues to that release.",
  "/relate CLN-9 blocks — blocks, related, or duplicate.",
  "/docs — related documents.",
  "/ask … — read-only reply when an admin enables it.",
  "/help — this list.",
].join("\n");

export function isBotCommandReply(body: string | null | undefined): boolean {
  if (!body) return false;
  return body.includes(GITHUB_COMMAND_MARKER) || body.includes(CLINE_LINK_MARKER_PREFIX);
}

export function issueRefFromToken(token: string): string {
  const trimmed = token.trim().replace(/[>,.)\]]+$/, "");
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const parts = new URL(trimmed).pathname.split("/").filter(Boolean);
      const at = parts.lastIndexOf("issues");
      if (at >= 0 && parts[at + 1]) return decodeURIComponent(parts[at + 1]);
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

export function parseGithubCommand(body: string | null | undefined): GithubCommand | null {
  if (!body || isBotCommandReply(body)) return null;
  const text = body.trim();
  const first = text.split(/\r?\n/, 1)[0]?.trim() ?? "";
  if (!first.startsWith("/")) return null;
  const link = first.match(/^\/(link|unlink)\s+(\S+)\s*$/i);
  if (link?.[1] && link[2]) return { name: link[1].toLowerCase() as "link" | "unlink", ref: issueRefFromToken(link[2]) };
  if (/^\/(link|unlink)\b/i.test(first)) return { name: "usage", text: "Usage: /link CLN-123" };
  if (/^\/status\s*$/i.test(first)) return { name: "status" };
  if (/^\/docs\s*$/i.test(first)) return { name: "docs" };
  if (/^\/help\s*$/i.test(first)) return { name: "help" };
  const release = first.match(/^\/release\s+(\S+)\s*$/i);
  if (release?.[1]) return { name: "release", version: release[1] };
  if (/^\/release\b/i.test(first)) return { name: "usage", text: "Usage: /release 1.4" };
  const relate = first.match(/^\/relate\s+(\S+)\s+([A-Za-z][A-Za-z _-]*)\s*$/i);
  if (relate?.[1] && relate[2]) {
    const word = relate[2].toLowerCase().replace(/[_ ]+/g, "-");
    const relation = word === "related" ? "related" : word === "blocks" ? "blocks" : word === "blocked-by" ? "blocked_by" : word === "duplicate" ? "duplicate" : null;
    if (!relation) return { name: "usage", text: "Usage: /relate CLN-9 blocks" };
    return { name: "relate", ref: issueRefFromToken(relate[1]), relation };
  }
  if (/^\/relate\b/i.test(first)) return { name: "usage", text: "Usage: /relate CLN-9 blocks" };
  if (/^\/ask\b/i.test(first)) {
    const inline = first.replace(/^\/ask\b/i, "").trim();
    const rest = text.split(/\r?\n/).slice(1).join("\n").trim();
    return { name: "ask", prompt: [inline, rest].filter(Boolean).join("\n") };
  }
  return { name: "usage", text: `Unknown command.\n\n${GITHUB_COMMAND_HELP}` };
}