import { generateKeyBetween } from "./fractional-index.js";

/** Sidebar order. Manual keeps fractional ranks. The others are display-only. */
export type DocSortMode = "manual" | "title-asc" | "title-desc" | "updated";

export const DOC_SORT_MODES: readonly DocSortMode[] = ["manual", "title-asc", "title-desc", "updated"];

export function parseDocSort(value: unknown): DocSortMode {
  return typeof value === "string" && (DOC_SORT_MODES as readonly string[]).includes(value) ? (value as DocSortMode) : "manual";
}

/** `PRD 00` < `PRD 02` < `PRD 10` < `PRD 27`, case-insensitive. */
export function compareNaturalTitle(left: string, right: string): number {
  return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" });
}

export type SortableNode = {
  id: string;
  rank: string;
  title: string;
  updatedAt?: string | null;
};

function compareRank(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function compareUpdated(left: SortableNode, right: SortableNode): number {
  const a = left.updatedAt ? Date.parse(left.updatedAt) : 0;
  const b = right.updatedAt ? Date.parse(right.updatedAt) : 0;
  const aTime = Number.isFinite(a) ? a : 0;
  const bTime = Number.isFinite(b) ? b : 0;
  if (aTime !== bTime) return bTime - aTime;
  return compareNaturalTitle(left.title, right.title) || compareRank(left.id, right.id);
}

export function compareTreeItems(left: SortableNode, right: SortableNode, mode: DocSortMode): number {
  if (mode === "title-asc") return compareNaturalTitle(left.title, right.title) || compareRank(left.id, right.id);
  if (mode === "title-desc") return compareNaturalTitle(right.title, left.title) || compareRank(left.id, right.id);
  if (mode === "updated") return compareUpdated(left, right);
  return compareRank(left.rank, right.rank) || compareNaturalTitle(left.title, right.title) || compareRank(left.id, right.id);
}

export function sortTreeItems<T extends SortableNode>(items: readonly T[], mode: DocSortMode): T[] {
  return items.slice().sort((left, right) => compareTreeItems(left, right, mode));
}

/** Insert `activeId` before or after `overId`. Returns null when the order does not change. */
export function reorderIds(ids: readonly string[], activeId: string, overId: string, place: "before" | "after"): string[] | null {
  if (!activeId || !overId || activeId === overId) return null;
  const next = ids.filter((id) => id !== activeId);
  const index = next.indexOf(overId);
  if (index < 0) return null;
  next.splice(place === "after" ? index + 1 : index, 0, activeId);
  if (next.length === ids.length && next.every((id, position) => id === ids[position])) return null;
  return next;
}

/**
 * Ranks that persist `ids` in order.
 * An order that is already strictly increasing keeps its keys.
 * Duplicate or out-of-order keys (every sibling still on `a0`) are rewritten.
 */
export function planRankUpdates(ids: readonly string[], current: ReadonlyMap<string, string>): { id: string; rank: string }[] {
  if (ids.length === 0) return [];
  const existing = ids.map((id) => current.get(id) ?? "");
  const keep = existing.every((rank, index) => rank.length > 0 && (index === 0 || existing[index - 1]! < rank));
  if (keep) return [];
  const updates: { id: string; rank: string }[] = [];
  let prev: string | null = null;
  for (const id of ids) {
    const rank = generateKeyBetween(prev, null);
    prev = rank;
    if (current.get(id) !== rank) updates.push({ id, rank });
  }
  return updates;
}
