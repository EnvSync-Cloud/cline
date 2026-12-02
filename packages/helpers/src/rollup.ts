export type InitiativeEdge = { parentId: string; childId: string };

function childrenOf(edges: InitiativeEdge[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const edge of edges) {
    const list = map.get(edge.parentId) ?? [];
    list.push(edge.childId);
    map.set(edge.parentId, list);
  }
  return map;
}

function parentsOf(edges: InitiativeEdge[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const edge of edges) {
    const list = map.get(edge.childId) ?? [];
    list.push(edge.parentId);
    map.set(edge.childId, list);
  }
  return map;
}

function reaches(start: string, target: string, next: Map<string, string[]>): boolean {
  const seen = new Set<string>();
  const stack = [start];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || seen.has(current)) continue;
    if (current === target) return true;
    seen.add(current);
    for (const child of next.get(current) ?? []) stack.push(child);
  }
  return false;
}

function chainLength(start: string, next: Map<string, string[]>, seen = new Set<string>()): number {
  if (seen.has(start)) return 1;
  seen.add(start);
  const below = next.get(start) ?? [];
  if (below.length === 0) return 1;
  return 1 + Math.max(...below.map((id) => chainLength(id, next, new Set(seen))));
}

/** Longest path through `id`, counting nodes. A chain of 5 nodes has depth 5. */
export function initiativeDepth(edges: InitiativeEdge[], id: string): number {
  return chainLength(id, parentsOf(edges)) + chainLength(id, childrenOf(edges)) - 1;
}

export function assertInitiativeLink(edges: InitiativeEdge[], parentId: string, childId: string, maxDepth: number): void {
  if (parentId === childId) throw new Error("An initiative cannot contain itself.");
  if (edges.some((edge) => edge.parentId === parentId && edge.childId === childId)) return;
  const children = childrenOf(edges);
  if (reaches(childId, parentId, children)) throw new Error("That link would cycle the initiative tree.");
  const next = [...edges, { parentId, childId }];
  const depth = Math.max(initiativeDepth(next, parentId), initiativeDepth(next, childId));
  if (depth > maxDepth) throw new Error(`Initiatives can only nest ${maxDepth} levels deep.`);
}

export function descendantIds(edges: InitiativeEdge[], rootId: string): string[] {
  const children = childrenOf(edges);
  const seen = new Set<string>();
  const stack = [rootId];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || seen.has(current)) continue;
    seen.add(current);
    for (const child of children.get(current) ?? []) stack.push(child);
  }
  return [...seen];
}
