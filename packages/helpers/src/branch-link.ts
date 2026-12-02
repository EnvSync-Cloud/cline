import { TEAM_KEY_REGEX } from "@cline/config";

export type ExtractedIssueKey = {
  teamKey: string;
  number: number;
  raw: string;
};

const KEY_PATTERN = /\b([A-Za-z][A-Za-z0-9]{1,5})-(\d+)(?:-[A-Za-z0-9-]+)?\b/g;

/** Pull ticket keys from a branch, title, or body. `cln-12-slug` counts as CLN-12. */
export function extractIssueKeys(text: string | null | undefined, teamKeys: readonly string[]): ExtractedIssueKey[] {
  if (!text) return [];
  const allowed = new Set(teamKeys.map((key) => key.trim().toUpperCase()).filter((key) => TEAM_KEY_REGEX.test(key)));
  const seen = new Set<string>();
  const found: ExtractedIssueKey[] = [];
  for (const match of text.matchAll(KEY_PATTERN)) {
    const teamKey = match[1]?.toUpperCase();
    const number = Number(match[2]);
    if (!teamKey || !allowed.has(teamKey) || !Number.isInteger(number) || number <= 0) continue;
    const raw = `${teamKey}-${number}`;
    if (seen.has(raw)) continue;
    seen.add(raw);
    found.push({ teamKey, number, raw });
  }
  return found;
}
