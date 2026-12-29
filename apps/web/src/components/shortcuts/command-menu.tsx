"use client";

import { createDocAction, createMeetingNoteAction, publishDocAction, searchCatalogAction, searchWorkspaceAction } from "@/lib/actions";
import { StatusIcon } from "@/components/issues/status-icon";
import { SIDEBAR_ITEMS } from "@/components/shell/sidebar-prefs";
import { buildPalette, nextPaletteFilter, paletteStatus, stopFilterPillEnter, type PaletteFilter } from "@/lib/palette-search";
import { GO_ROUTES, comboText, isMacPlatform, shortcutById, type ShortcutId } from "@/lib/shortcuts/definitions";
import { DELETE_DOC_EVENT, SHORTCUT_EVENT, TOGGLE_SIDEBAR_EVENT, openShortcutsSheet, requestCompose } from "@/lib/shortcuts/events";
import type { PickerTarget } from "@/lib/shortcuts/definitions";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, Dialog, DialogContent, DialogTitle, cn, toast } from "@cline/ui";
import type { CatalogHit, SearchHit } from "@cline/db";
import { BarChart3, Box, FilePlus, FileText, GitPullRequest, Keyboard, Map as MapIcon, PanelLeft, PenLine, Plug, Plus, Rocket, Search, Settings, Users } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";

const ICON = "h-3.5 w-3.5";
const RECENT_KEY = "cline.palette.recent";
const FILTERS: { id: PaletteFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "issues", label: "Issues" },
  { id: "docs", label: "Docs" },
];

type MenuItem = {
  id: string;
  label: string;
  group: string;
  hint?: string;
  shortcut?: string;
  snippet?: string;
  meta?: string;
  search?: boolean;
  icon?: ReactNode;
  href?: string;
  onSelect: () => void;
};

type RecentItem = { id: string; label: string; href: string; hint?: string };

const JUMP_EXTRA: { href: string; label: string; icon: ReactNode }[] = [
  { href: "/releases", label: "Releases", icon: <Rocket className={ICON} /> },
  { href: "/analytics", label: "Analytics", icon: <BarChart3 className={ICON} /> },
  { href: "/roadmap", label: "Roadmap", icon: <MapIcon className={ICON} /> },
];

function readRecent(): RecentItem[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? "[]") as RecentItem[];
    if (!Array.isArray(raw)) return [];
    return raw.filter((item) => item && typeof item.href === "string" && typeof item.label === "string").slice(0, 8);
  } catch {
    return [];
  }
}

function remember(item: RecentItem) {
  const next = [item, ...readRecent().filter((row) => row.href !== item.href)].slice(0, 8);
  window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
}

function pick(action: PickerTarget) {
  window.dispatchEvent(new CustomEvent(SHORTCUT_EVENT, { detail: { action }, cancelable: true }));
}

function pageCommands(pathname: string, later: (run: () => void) => () => void): MenuItem[] {
  const doc = document.querySelector<HTMLElement>("[data-doc-id]");
  if (doc?.dataset.docId && pathname.startsWith("/docs/")) {
    const id = doc.dataset.docId;
    const items: MenuItem[] = [
      {
        id: "doc-copy",
        label: "Copy link",
        group: "This page",
        onSelect: later(() => {
          const url = `${window.location.origin}/docs/${id}`;
          void navigator.clipboard?.writeText(url).then(
            () => toast("Copied", url),
            () => toast("Could not copy"),
          );
        }),
      },
    ];
    if (doc.dataset.docCanEdit === "true") {
      items.push({
        id: "doc-publish",
        label: "Publish",
        group: "This page",
        onSelect: later(() => {
          void publishDocAction(id)
            .then((slug) => toast("Published", `/p/${slug}`))
            .catch((error: unknown) => toast("Could not publish", error instanceof Error ? error.message : "Could not publish."));
        }),
      });
    }
    if (doc.dataset.docCanOwn === "true") {
      items.push({
        id: "doc-delete",
        label: "Delete",
        group: "This page",
        onSelect: later(() => window.dispatchEvent(new Event(DELETE_DOC_EVENT))),
      });
    }
    return items;
  }
  if (document.querySelector("[data-issue-key]")) {
    const actions: { id: string; label: string; action: PickerTarget }[] = [
      { id: "issue-status", label: "Change status", action: "status" },
      { id: "issue-assignee", label: "Change assignee", action: "assignee" },
      { id: "issue-priority", label: "Change priority", action: "priority" },
    ];
    return actions.map((item) => ({
      id: item.id,
      label: item.label,
      group: "This page",
      onSelect: later(() => pick(item.action)),
    }));
  }
  if (pathname.startsWith("/reviews")) {
    return [
      {
        id: "review-link",
        label: "Link to issue",
        group: "This page",
        icon: <GitPullRequest className={ICON} />,
        onSelect: later(() => document.getElementById("review-link")?.focus()),
      },
    ];
  }
  return [];
}

/** Workspace-wide ⌘K menu: create, jump, this-page actions, and search. */
export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<PaletteFilter>("all");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [catalog, setCatalog] = useState<CatalogHit[]>([]);
  const [resultQuery, setResultQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [recent, setRecent] = useState<RecentItem[]>([]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setFilter("all");
      setHits([]);
      setCatalog([]);
      setResultQuery("");
      setSearching(false);
      return;
    }
    setRecent(readRecent());
  }, [open]);

  useEffect(() => {
    if (!query.trim()) setFilter("all");
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const text = query.trim();
    if (!text) {
      setHits([]);
      setCatalog([]);
      setResultQuery("");
      setSearching(false);
      return;
    }
    let stale = false;
    setSearching(true);
    const handle = window.setTimeout(() => {
      void Promise.all([searchWorkspaceAction(text).catch(() => [] as SearchHit[]), searchCatalogAction(text).catch(() => [] as CatalogHit[])])
        .then(([nextHits, nextCatalog]) => {
          if (stale) return;
          setHits(nextHits);
          setCatalog(nextCatalog);
          setResultQuery(text);
        })
        .finally(() => {
          if (!stale) setSearching(false);
        });
    }, 160);
    return () => {
      stale = true;
      window.clearTimeout(handle);
    };
  }, [open, query]);

  const commands = useMemo<MenuItem[]>(() => {
    const mac = isMacPlatform();
    const text = (id: ShortcutId) => comboText(shortcutById(id).combos[0]!, mac);
    const later = (run: () => void) => () => void window.setTimeout(run, 40);
    const go = (href: string, label: string, hint?: string) =>
      later(() => {
        remember({ id: href, label, href, hint });
        router.push(href);
      });
    const shortcutFor = (href: string) => {
      const route = Object.values(GO_ROUTES).find((item) => item.href === href);
      return route ? text(route.id) : undefined;
    };
    const jump: MenuItem[] = [
      ...SIDEBAR_ITEMS.map((item) => ({
        id: `jump-${item.id}`,
        label: item.label,
        group: "Jump to",
        shortcut: shortcutFor(item.href),
        icon: <item.icon className={ICON} />,
        href: item.href,
        onSelect: go(item.href, item.label),
      })),
      ...JUMP_EXTRA.map((item) => ({
        id: `jump-${item.href}`,
        label: item.label,
        group: "Jump to",
        icon: item.icon,
        href: item.href,
        onSelect: go(item.href, item.label),
      })),
    ];
    const create: MenuItem[] = [
      { id: "create-issue", label: "Create issue", group: "Create", shortcut: text("create-issue"), icon: <Plus className={ICON} />, onSelect: later(requestCompose) },
      {
        id: "create-doc",
        label: "Create document",
        group: "Create",
        icon: <FilePlus className={ICON} />,
        onSelect: later(() => {
          void createDocAction("Untitled")
            .then((doc) => router.push(`/docs/${doc.id}`))
            .catch((error: unknown) => toast("Could not create", error instanceof Error ? error.message : "Could not create."));
        }),
      },
      {
        id: "create-note",
        label: "New meeting note",
        group: "Create",
        icon: <PenLine className={ICON} />,
        onSelect: later(() => {
          void createMeetingNoteAction()
            .then((doc) => router.push(`/docs/${doc.id}`))
            .catch((error: unknown) => toast("Could not create", error instanceof Error ? error.message : "Could not create."));
        }),
      },
      { id: "create-initiative", label: "Create initiative", group: "Create", icon: <Plus className={ICON} />, onSelect: go("/initiatives?new=1", "Initiatives") },
      { id: "create-project", label: "Create project", group: "Create", icon: <Box className={ICON} />, onSelect: go("/projects", "Projects") },
      { id: "create-release", label: "Create release", group: "Create", icon: <Rocket className={ICON} />, onSelect: go("/releases", "Releases") },
    ];
    const tools: MenuItem[] = [
      { id: "search", label: "Search", group: "Commands", shortcut: text("search"), icon: <Search className={ICON} />, onSelect: go("/search", "Search") },
      {
        id: "mcp",
        label: "Run MCP tool…",
        group: "Commands",
        icon: <Plug className={ICON} />,
        onSelect: later(() => {
          if (pathname.startsWith("/issues/")) window.dispatchEvent(new Event("cline:run-mcp"));
          else router.push("/settings/account/connections");
        }),
      },
      { id: "toggle-sidebar", label: "Toggle sidebar", group: "Commands", shortcut: text("toggle-sidebar"), icon: <PanelLeft className={ICON} />, onSelect: () => window.dispatchEvent(new Event(TOGGLE_SIDEBAR_EVENT)) },
      { id: "shortcuts", label: "Keyboard shortcuts", group: "Commands", shortcut: text("shortcuts"), icon: <Keyboard className={ICON} />, onSelect: later(openShortcutsSheet) },
      { id: "settings", label: "Settings", group: "Commands", shortcut: text("go-settings"), icon: <Settings className={ICON} />, onSelect: go("/settings", "Settings") },
    ];
    const here = open ? pageCommands(pathname, later) : [];
    const history: MenuItem[] = query.trim()
      ? []
      : recent.map((item) => ({
          id: `recent-${item.href}`,
          label: item.label,
          hint: item.hint,
          group: "Recent",
          href: item.href,
          onSelect: go(item.href, item.label, item.hint),
        }));
    return [...here, ...create, ...history, ...jump, ...tools];
  }, [open, pathname, query, recent, router]);

  const text = query.trim();
  const showSearching = Boolean(text) && (searching || resultQuery !== text);
  const liveHits = resultQuery === text ? hits : [];
  const liveCatalog = resultQuery === text ? catalog : [];
  const commandById = new Map(commands.map((item) => [item.id, item]));
  const model = buildPalette({
    query,
    filter,
    commands: commands.map((item) => ({ id: item.id, label: item.label, group: item.group, hint: item.hint, shortcut: item.shortcut, href: item.href })),
    hits: liveHits,
    catalog: liveCatalog,
  });
  const items = model.groups.flatMap((group) =>
    group.entries.flatMap((entry) => {
      if (entry.source === "command") {
        const command = commandById.get(entry.id);
        return command ? [command] : [];
      }
      const href = entry.href ?? "/";
      const icon =
        entry.source === "issue" ? (
          <StatusIcon name={entry.status || "Todo"} />
        ) : entry.source === "doc" ? (
          <FileText className={ICON} />
        ) : entry.catalogKind === "member" ? (
          <Users className={ICON} />
        ) : entry.catalogKind === "release" ? (
          <Rocket className={ICON} />
        ) : (
          <Box className={ICON} />
        );
      const item: MenuItem = {
        id: entry.id,
        label: entry.label,
        group: entry.group,
        hint: entry.hint,
        snippet: entry.snippet,
        meta: entry.meta,
        search: entry.source === "issue" || entry.source === "doc",
        icon,
        href,
        onSelect: () => {
          remember({ id: href, label: entry.label, href, hint: entry.hint });
          router.push(href);
        },
      };
      return [item];
    }),
  );
  const grouped = model.groups
    .map((group) => ({ name: group.name, rows: items.filter((item) => group.entries.some((entry) => entry.id === item.id)) }))
    .filter((group) => group.rows.length > 0);
  const [active, setActive] = useState("");
  const firstId = items[0]?.id ?? "";
  const signature = `${filter}:${items.map((item) => item.id).join("|")}`;

  useEffect(() => {
    setActive(firstId);
    // cmdk does not re-select when the list is replaced from outside.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, open]);

  function onFilterKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    const next = nextPaletteFilter(filter, event.key);
    if (next) {
      event.preventDefault();
      event.stopPropagation();
      setFilter(next);
      queueMicrotask(() => document.getElementById(`palette-filter-${next}`)?.focus());
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      document.getElementById("command-menu-input")?.focus();
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="top-[16%] w-[min(640px,calc(100vw-2rem))] gap-0 overflow-hidden rounded-xl border-border bg-popover p-0 text-popover-foreground shadow-2xl">
        <DialogTitle className="sr-only">Command menu</DialogTitle>
        <Command shouldFilter={false} loop value={active} onValueChange={setActive} className="max-h-[520px] rounded-none bg-transparent text-popover-foreground">
          <CommandInput
            id="command-menu-input"
            autoFocus
            value={query}
            onValueChange={setQuery}
            placeholder="Search issues and docs, or jump…"
            className="h-11 px-1 text-[14px] placeholder:text-muted-foreground"
            onKeyDown={(event) => {
              if (!event.altKey || !text) return;
              const next = nextPaletteFilter(filter, event.key);
              if (!next) return;
              event.preventDefault();
              setFilter(next);
            }}
          />
          {text ? (
            <div role="tablist" aria-label="Filter search" className="flex gap-1 px-3 pb-2" onKeyDown={onFilterKey}>
              {FILTERS.map((item) => {
                const selected = filter === item.id;
                return (
                  <button
                    key={item.id}
                    id={`palette-filter-${item.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setFilter(item.id)}
                    onKeyDown={(event) => stopFilterPillEnter(event)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected ? "border-border bg-accent text-accent-foreground" : "border-transparent text-muted-foreground hover:bg-accent/70 hover:text-foreground",
                    )}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          ) : null}
          {showSearching ? (
            <p className="px-3 pb-1 text-[11px] text-muted-foreground" aria-live="polite">
              Searching…
            </p>
          ) : null}
          <CommandList id="command-menu-results" className="max-h-[420px] p-1.5">
            <CommandEmpty className="py-8 text-[13px] text-muted-foreground">{paletteStatus({ searching: showSearching, filter, query })}</CommandEmpty>
            {grouped.map((group) => (
              <CommandGroup key={group.name} heading={group.name}>
                {group.rows.map((item) => (
                  <CommandItem
                    key={item.id}
                    value={item.id}
                    onSelect={() => {
                      onOpenChange(false);
                      item.onSelect();
                    }}
                    className={cn(
                      "gap-2.5 rounded-lg px-2.5 text-[13px] aria-selected:bg-accent aria-selected:text-accent-foreground",
                      item.search ? "items-start py-2" : "h-9",
                    )}
                  >
                    <span className={cn("flex w-4 shrink-0 items-center justify-center text-muted-foreground", item.search && "mt-0.5")}>{item.icon}</span>
                    {item.search ? (
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          {item.hint ? <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{item.hint}</span> : null}
                          <span className="min-w-0 flex-1 truncate">{item.label}</span>
                          {item.meta ? <span className="shrink-0 text-[11px] text-muted-foreground">{item.meta}</span> : null}
                        </span>
                        {item.snippet ? <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">{item.snippet}</span> : null}
                      </span>
                    ) : (
                      <>
                        {item.hint ? <span className="w-20 shrink-0 truncate font-mono text-[11px] text-muted-foreground">{item.hint}</span> : null}
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {item.shortcut ? (
                          <kbd className="shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-[11px] text-muted-foreground">{item.shortcut}</kbd>
                        ) : null}
                      </>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
