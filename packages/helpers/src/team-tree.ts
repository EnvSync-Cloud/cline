import { MAX_TEAM_DEPTH, type TeamInherit } from "@cline/config";

export type TreeRow = {
  id: string;
  parentTeamId: string | null;
};

export type TeamTree<T extends TreeRow> = T & { children: TeamTree<T>[] };

export function buildTree<T extends TreeRow>(rows: T[]): TeamTree<T>[] {
  const nodes = new Map<string, TeamTree<T>>();
  for (const row of rows) nodes.set(row.id, { ...row, children: [] });
  const roots: TeamTree<T>[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentTeamId ? nodes.get(node.parentTeamId) : undefined;
    if (parent && parent.id !== node.id) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export function assertDepth(depth: number): void {
  if (!Number.isInteger(depth) || depth < 1 || depth > MAX_TEAM_DEPTH) {
    throw new Error(`Teams can be nested at most ${MAX_TEAM_DEPTH} levels deep.`);
  }
}

/** Walk parent ids. True when `newParentId` is `teamId` or one of its descendants. */
export function wouldCycle(teamId: string, newParentId: string | null, parentOf: Map<string, string | null>): boolean {
  let current = newParentId;
  const seen = new Set<string>();
  while (current) {
    if (current === teamId || seen.has(current)) return true;
    seen.add(current);
    current = parentOf.get(current) ?? null;
  }
  return false;
}

export function suggestTeamKey(name: string): string {
  const letters = name.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (letters.length >= 2) return letters.slice(0, 4);
  return "TM";
}

/** When a flag is on, the parent's value replaces the team's own value. */
export function inheritedSettings<T extends Record<keyof TeamInherit, unknown>>(team: { inherit: TeamInherit }, parent: T | null, own: T): T {
  if (!parent) return own;
  const next = { ...own };
  (Object.keys(team.inherit) as (keyof TeamInherit)[]).forEach((key) => {
    if (team.inherit[key]) next[key] = parent[key];
  });
  return next;
}
