export type MentionMember = { id: string; name: string | null; email: string; avatarUrl: string | null };

/** Mirrors `mentionUserIds` in @cline/db: a handle is the full email, the email local part, or the name without spaces. */
export function memberKeys(member: MentionMember): string[] {
  const email = member.email.toLowerCase();
  const local = email.split("@")[0] ?? "";
  const name = (member.name ?? "").toLowerCase().replace(/\s+/g, "");
  return [email, local, ...(name.length > 1 ? [name] : [])];
}

/** The `@handle` token inserted for a member: the email local part, or the full email when two members would share it. */
export function mentionHandle(member: MentionMember, members: MentionMember[]): string {
  const local = member.email.split("@")[0] ?? member.email;
  const clash = members.some((other) => other.id !== member.id && memberKeys(other).includes(local.toLowerCase()));
  return clash ? member.email : local;
}

export function resolveMention(handle: string, members: MentionMember[]): MentionMember | null {
  const key = handle.toLowerCase();
  return members.find((member) => memberKeys(member).includes(key)) ?? null;
}

export type MentionQuery = { start: number; end: number; query: string };

/** The `@query` the caret is currently inside, when the `@` starts the text or follows whitespace or an opening bracket. */
export function findMentionQuery(value: string, caret: number): MentionQuery | null {
  let index = caret - 1;
  while (index >= 0 && /[A-Za-z0-9._%+-]/.test(value[index] ?? "")) index -= 1;
  if (index < 0 || value[index] !== "@") return null;
  const before = value[index - 1];
  if (before !== undefined && !/[\s([{]/.test(before)) return null;
  return { start: index, end: caret, query: value.slice(index + 1, caret) };
}

export function filterMembers(members: MentionMember[], query: string, limit = 8): MentionMember[] {
  const needle = query.toLowerCase();
  if (!needle) return members.slice(0, limit);
  const scored: { member: MentionMember; score: number }[] = [];
  for (const member of members) {
    const name = (member.name ?? "").toLowerCase();
    const email = member.email.toLowerCase();
    const local = email.split("@")[0] ?? "";
    let score = -1;
    if (local.startsWith(needle) || name.startsWith(needle) || name.replace(/\s+/g, "").startsWith(needle)) score = 0;
    else if (name.split(/\s+/).some((part) => part.startsWith(needle))) score = 1;
    else if (name.includes(needle) || email.includes(needle)) score = 2;
    if (score >= 0) scored.push({ member, score });
  }
  return scored.sort((a, b) => a.score - b.score).slice(0, limit).map((item) => item.member);
}

const MENTION_PATTERN = /(?<![\w@])@([A-Za-z0-9._%+-]+(?:@[A-Za-z0-9.-]+\.[A-Za-z]{2,})?)/g;

export type MentionPart = { type: "text"; text: string } | { type: "mention"; text: string; member: MentionMember };

/** Splits text on `@handle` tokens that belong to a workspace member; unknown handles stay plain text. */
export function splitMentions(text: string, members: MentionMember[]): MentionPart[] {
  if (!text.includes("@") || members.length === 0) return [{ type: "text", text }];
  const parts: MentionPart[] = [];
  let last = 0;
  for (const match of text.matchAll(MENTION_PATTERN)) {
    const start = match.index ?? 0;
    let handle = match[1] ?? "";
    const trimmed = handle.replace(/[._%+-]+$/, "");
    const member = resolveMention(trimmed, members);
    if (!member) continue;
    handle = trimmed;
    const end = start + 1 + handle.length;
    if (start > last) parts.push({ type: "text", text: text.slice(last, start) });
    parts.push({ type: "mention", text: text.slice(start, end), member });
    last = end;
  }
  if (last === 0) return [{ type: "text", text }];
  if (last < text.length) parts.push({ type: "text", text: text.slice(last) });
  return parts;
}
