export type ReleaseNotePull = { url: string | null; externalId: string; title: string };

export type ReleaseNoteIssue = {
  key: string;
  title: string;
  labels: string[];
  prs: ReleaseNotePull[];
};

export type GateIssue = {
  id: string;
  key: string;
  title: string;
  state: string;
  waived: boolean;
  trashed: boolean;
};

export type GatePull = {
  id: string;
  issueId: string;
  title: string;
  state: string;
  url: string | null;
  externalId: string;
  waived: boolean;
};

export type ReleaseBlocker = { kind: "issue" | "pr" | "empty"; id: string; label: string };

const FIXED = /bug|fix/i;
const CHANGED = /change|improv|refactor|perf|chore/i;

export function noteBucket(labels: string[]): "Added" | "Fixed" | "Changed" {
  if (labels.some((name) => FIXED.test(name))) return "Fixed";
  if (labels.some((name) => CHANGED.test(name))) return "Changed";
  return "Added";
}

function pullLabel(pull: ReleaseNotePull): string {
  const title = (pull.title || `#${pull.externalId}`).replace(/[\[\]]/g, "");
  if (!pull.url) return title;
  return `[${title}](${pull.url})`;
}

/** Deterministic notes. Titles, keys, labels, and pull request URLs only. */
export function draftReleaseNotes(issues: ReleaseNoteIssue[]): string {
  const groups: Record<"Added" | "Fixed" | "Changed", string[]> = { Added: [], Fixed: [], Changed: [] };
  for (const issue of issues) {
    const pulls = issue.prs.map(pullLabel).filter(Boolean);
    const suffix = pulls.length > 0 ? ` (${pulls.join(", ")})` : "";
    groups[noteBucket(issue.labels)].push(`- ${issue.key} ${issue.title}${suffix}`);
  }
  const parts = (["Added", "Fixed", "Changed"] as const).flatMap((name) => {
    if (groups[name].length === 0) return [];
    return [`## ${name}`, "", ...groups[name], ""];
  });
  if (parts.length === 0) return "No issues are attached.\n";
  return `${parts.join("\n").trimEnd()}\n`;
}

/** Ready when every attached issue is Done or waived and every pull request is merged or waived. */
export function releaseGateFrom(issues: GateIssue[], pulls: GatePull[]): { ready: boolean; blockers: ReleaseBlocker[] } {
  const blockers: ReleaseBlocker[] = [];
  const live = issues.filter((issue) => !issue.trashed);
  if (live.length === 0) blockers.push({ kind: "empty", id: "", label: "Attach at least one issue." });
  for (const issue of live) {
    if (issue.waived || issue.state === "Done") continue;
    blockers.push({ kind: "issue", id: issue.id, label: `${issue.key} is ${issue.state || "open"}` });
  }
  for (const pull of pulls) {
    if (pull.waived || pull.state === "merged") continue;
    const issue = issues.find((item) => item.id === pull.issueId);
    const name = pull.title || `#${pull.externalId}`;
    blockers.push({ kind: "pr", id: pull.id, label: `${issue?.key ?? "Issue"} · ${name} is ${pull.state}` });
  }
  return { ready: blockers.length === 0, blockers };
}

export type ChangelogBlock =
  | { type: "heading"; text: string }
  | { type: "item"; text: string; href: string | null; label: string | null }
  | { type: "paragraph"; text: string };

function safeHref(value: string): string | null {
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") return url.toString();
  } catch {
    return null;
  }
  return null;
}

/** Turns the saved notes into blocks. Link targets are http(s) or a same-site path. */
export function changelogBlocks(markdown: string): ChangelogBlock[] {
  const blocks: ChangelogBlock[] = [];
  for (const raw of markdown.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("## ")) {
      blocks.push({ type: "heading", text: line.slice(3).trim() });
      continue;
    }
    if (line.startsWith("- ")) {
      const body = line.slice(2);
      const match = body.match(/\[([^\]]+)\]\(([^)\s]+)\)/);
      blocks.push({
        type: "item",
        text: body.replace(/\[[^\]]+\]\([^)\s]+\)/g, match?.[1] ?? ""),
        label: match?.[1] ?? null,
        href: match?.[2] ? safeHref(match[2]) : null,
      });
      continue;
    }
    blocks.push({ type: "paragraph", text: line });
  }
  return blocks;
}
