import type { RelationType, RelationView } from "@cline/config/constants";

export function relationView(type: RelationType, direction: "out" | "in"): RelationView {
  if (type === "related") return "related";
  if (type === "duplicate") return direction === "out" ? "duplicate" : "duplicated_by";
  return direction === "out" ? "blocks" : "blocked_by";
}

/** True when adding `from blocks to` would loop through existing blocks edges. */
export function wouldBlockCycle(edges: { from: string; to: string }[], from: string, to: string): boolean {
  if (from === to) return true;
  const next = new Map<string, string[]>();
  for (const edge of edges) {
    const list = next.get(edge.from) ?? [];
    list.push(edge.to);
    next.set(edge.from, list);
  }
  const stack = [to];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node || seen.has(node)) continue;
    if (node === from) return true;
    seen.add(node);
    for (const child of next.get(node) ?? []) stack.push(child);
  }
  return false;
}

export function wouldParentCycle(parentOf: Map<string, string | null>, issueId: string, parentId: string | null): boolean {
  if (!parentId) return false;
  const seen = new Set<string>();
  let current: string | null = parentId;
  while (current) {
    if (current === issueId || seen.has(current)) return true;
    seen.add(current);
    current = parentOf.get(current) ?? null;
  }
  return false;
}
