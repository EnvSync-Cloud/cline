import type { DocCommentRecord } from "@cline/db";

export type Thread = {
  blockId: string;
  /** Oldest first. The first comment starts the thread; the rest are replies. */
  comments: DocCommentRecord[];
  resolved: boolean;
  excerpt: string;
};

export type Draft = { blockId: string; excerpt: string };

/** Comments are stored per block. Every comment on the same block belongs to one thread. */
export function groupThreads(comments: DocCommentRecord[]): Thread[] {
  const byBlock = new Map<string, DocCommentRecord[]>();
  for (const comment of comments) {
    const list = byBlock.get(comment.blockId);
    if (list) list.push(comment);
    else byBlock.set(comment.blockId, [comment]);
  }
  const threads: Thread[] = [];
  for (const [blockId, list] of byBlock) {
    const sorted = [...list].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    threads.push({
      blockId,
      comments: sorted,
      resolved: sorted.every((comment) => Boolean(comment.resolvedAt)),
      excerpt: sorted.find((comment) => comment.excerpt)?.excerpt ?? "",
    });
  }
  return threads.sort((a, b) => new Date(a.comments[0]?.createdAt ?? 0).getTime() - new Date(b.comments[0]?.createdAt ?? 0).getTime());
}

export function relativeTime(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 45) return "just now";
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))}m ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.round(seconds / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function initialsOf(name: string): string {
  const parts = name.split(/[\s@._-]+/).filter(Boolean);
  return (`${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}` || name.slice(0, 1) || "?").toUpperCase();
}

export function avatarHue(seed: string): number {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) hash = (hash * 31 + seed.charCodeAt(index)) % 360;
  return hash;
}
