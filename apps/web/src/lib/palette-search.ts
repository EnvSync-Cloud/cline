export type PaletteFilter = "all" | "issues" | "docs";

export type PaletteCommand = {
  id: string;
  label: string;
  group: string;
  hint?: string;
  shortcut?: string;
  href?: string;
};

export type PaletteHit = {
  id: string;
  title: string;
  snippet: string;
  kind: "doc" | "issue";
  key?: string | null;
  status?: string | null;
  priority?: string | null;
  folder?: string | null;
  updatedAt?: string | null;
};

export type PaletteCatalog = {
  id: string;
  title: string;
  kind: "project" | "initiative" | "release" | "member";
  href: string;
};

export type PaletteEntry = {
  id: string;
  label: string;
  group: string;
  source: "command" | "issue" | "doc" | "catalog";
  hint?: string;
  shortcut?: string;
  href?: string;
  snippet?: string;
  meta?: string;
  status?: string;
  priority?: string;
  catalogKind?: PaletteCatalog["kind"];
};

const COMMAND_ORDER = ["This page", "Create", "Recent", "Jump to", "Commands"];
const CATALOG_ORDER = ["Projects", "Initiatives", "Releases", "Members"];
const FILTERS: PaletteFilter[] = ["all", "issues", "docs"];

const CATALOG_GROUP: Record<PaletteCatalog["kind"], string> = {
  project: "Projects",
  initiative: "Initiatives",
  release: "Releases",
  member: "Members",
};

const CATALOG_HINT: Record<PaletteCatalog["kind"], string> = {
  project: "Project",
  initiative: "Initiative",
  release: "Release",
  member: "Member",
};

export function searchHitHref(hit: { kind: "doc" | "issue"; id: string; key?: string | null }): string {
  if (hit.kind === "doc") return `/docs/${encodeURIComponent(hit.id)}`;
  return `/issues/${encodeURIComponent(hit.key || hit.id)}`;
}

export function priorityLabel(priority: string | null | undefined): string {
  if (!priority || priority === "none") return "";
  return priority.charAt(0).toUpperCase() + priority.slice(1);
}

export function issueMeta(status: string | null | undefined, priority: string | null | undefined): string {
  return [status?.trim(), priorityLabel(priority)].filter(Boolean).join(" · ");
}

export function formatSearchTime(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(date);
}

/** cmdk selects the active result on Enter and cancels the key's default. Stop that on a filter pill so the button's own click still runs. */
export function stopFilterPillEnter(event: { key: string; stopPropagation: () => void }): void {
  if (event.key === "Enter") event.stopPropagation();
}

export function nextPaletteFilter(current: PaletteFilter, key: string): PaletteFilter | null {
  const index = FILTERS.indexOf(current);
  if (key === "ArrowRight") return FILTERS[(index + 1) % FILTERS.length] ?? "all";
  if (key === "ArrowLeft") return FILTERS[(index - 1 + FILTERS.length) % FILTERS.length] ?? "all";
  if (key === "Home") return "all";
  if (key === "End") return "docs";
  return null;
}

export function paletteStatus(input: { searching: boolean; filter: PaletteFilter; query: string }): string {
  if (input.searching) return "Searching…";
  if (input.filter === "issues" && input.query.trim()) return "No matching issues.";
  if (input.filter === "docs" && input.query.trim()) return "No matching docs.";
  return "No results.";
}

function commandMatches(command: PaletteCommand, query: string): boolean {
  if (!query) return true;
  return `${command.label} ${command.hint ?? ""}`.toLowerCase().includes(query.toLowerCase());
}

function groupOrder(query: string, filter: PaletteFilter): string[] {
  if (!query) return [...COMMAND_ORDER];
  if (filter === "issues") return ["Issues", ...COMMAND_ORDER];
  if (filter === "docs") return ["Docs", ...COMMAND_ORDER];
  return ["Issues", "Docs", ...COMMAND_ORDER, ...CATALOG_ORDER];
}

export function buildPalette(input: {
  query: string;
  filter: PaletteFilter;
  commands: PaletteCommand[];
  hits: PaletteHit[];
  catalog: PaletteCatalog[];
}): { groups: { name: string; entries: PaletteEntry[] }[] } {
  const query = input.query.trim();
  const filter = query ? input.filter : "all";
  const entries: PaletteEntry[] = [];
  if (query && filter !== "docs") {
    for (const hit of input.hits.filter((item) => item.kind === "issue")) {
      entries.push({
        id: `issue-${hit.id}`,
        label: hit.title,
        group: "Issues",
        source: "issue",
        hint: hit.key || "Issue",
        href: searchHitHref(hit),
        snippet: hit.snippet,
        meta: issueMeta(hit.status, hit.priority),
        status: hit.status || undefined,
        priority: hit.priority || undefined,
      });
    }
  }
  if (query && filter !== "issues") {
    for (const hit of input.hits.filter((item) => item.kind === "doc")) {
      const folder = hit.folder?.trim() || "";
      const snippet = [folder, hit.snippet.trim()].filter(Boolean).join(" · ");
      entries.push({
        id: `doc-${hit.id}`,
        label: hit.title,
        group: "Docs",
        source: "doc",
        href: searchHitHref(hit),
        snippet,
        meta: formatSearchTime(hit.updatedAt),
      });
    }
  }
  for (const command of input.commands) {
    if (!commandMatches(command, query)) continue;
    entries.push({
      id: command.id,
      label: command.label,
      group: command.group,
      source: "command",
      hint: command.hint,
      shortcut: command.shortcut,
      href: command.href,
    });
  }
  if (query && filter === "all") {
    for (const hit of input.catalog) {
      entries.push({
        id: `${hit.kind}-${hit.id}`,
        label: hit.title,
        group: CATALOG_GROUP[hit.kind],
        source: "catalog",
        hint: CATALOG_HINT[hit.kind],
        href: hit.href,
        catalogKind: hit.kind,
      });
    }
  }
  const order = groupOrder(query, filter);
  const known = new Set(order);
  const extras = [...new Set(entries.map((entry) => entry.group).filter((group) => !known.has(group)))];
  const groups = [...order, ...extras]
    .map((name) => ({ name, entries: entries.filter((entry) => entry.group === name) }))
    .filter((group) => group.entries.length > 0);
  return { groups };
}
