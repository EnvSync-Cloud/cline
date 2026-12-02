"use client";

import { searchWorkspaceAction } from "@/lib/actions";
import { GO_ROUTES, comboText, isMacPlatform, shortcutById, type ShortcutId } from "@/lib/shortcuts/definitions";
import { TOGGLE_SIDEBAR_EVENT, openShortcutsSheet, requestCompose } from "@/lib/shortcuts/events";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, Dialog, DialogContent, DialogTitle } from "@cline/ui";
import type { SearchHit } from "@cline/db";
import { Box, Circle, FileText, Inbox, Keyboard, Layers, PanelLeft, Plug, Plus, Search, Settings, UserRound } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";

const ICON = "h-3.5 w-3.5";

type MenuItem = {
  id: string;
  label: string;
  group: string;
  hint?: string;
  shortcut?: string;
  icon?: ReactNode;
  onSelect: () => void;
};

const NAV_ICONS: Record<string, ReactNode> = {
  "go-inbox": <Inbox className={ICON} />,
  "go-my-issues": <UserRound className={ICON} />,
  "go-projects": <Box className={ICON} />,
  "go-views": <Layers className={ICON} />,
  "go-docs": <FileText className={ICON} />,
  "go-settings": <Settings className={ICON} />,
};

/** Workspace-wide ⌘K command menu: create, navigate, toggle UI and search issues and documents. */
export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setHits([]);
      setSearching(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const text = query.trim();
    if (!text) {
      setHits([]);
      setSearching(false);
      return;
    }
    let stale = false;
    setSearching(true);
    const handle = window.setTimeout(() => {
      void searchWorkspaceAction(text)
        .then((next) => {
          if (!stale) setHits(next);
        })
        .catch(() => {
          if (!stale) setHits([]);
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
    const list: MenuItem[] = [
      { id: "create-issue", label: "Create new issue", group: "Issues", shortcut: text("create-issue"), icon: <Plus className={ICON} />, onSelect: later(requestCompose) },
      ...Object.values(GO_ROUTES).map((route) => ({
        id: route.id,
        label: `Go to ${route.label}`,
        group: "Navigation",
        shortcut: text(route.id),
        icon: NAV_ICONS[route.id],
        onSelect: () => router.push(route.href),
      })),
      { id: "search", label: "Search", group: "Navigation", shortcut: text("search"), icon: <Search className={ICON} />, onSelect: () => router.push("/search") },
      {
        id: "mcp",
        label: "Run MCP tool…",
        group: "Issues",
        icon: <Plug className={ICON} />,
        onSelect: () => {
          if (pathname.startsWith("/issues/")) window.dispatchEvent(new Event("cline:run-mcp"));
          else router.push("/settings/account/connections");
        },
      },
      { id: "toggle-sidebar", label: "Toggle sidebar", group: "Interface", shortcut: text("toggle-sidebar"), icon: <PanelLeft className={ICON} />, onSelect: () => window.dispatchEvent(new Event(TOGGLE_SIDEBAR_EVENT)) },
      { id: "shortcuts", label: "Keyboard shortcuts", group: "Interface", shortcut: text("shortcuts"), icon: <Keyboard className={ICON} />, onSelect: later(openShortcutsSheet) },
    ];
    const needle = query.trim().toLowerCase();
    return needle ? list.filter((item) => item.label.toLowerCase().includes(needle)) : list;
  }, [router, pathname, query]);

  const results: MenuItem[] = hits.map((hit) => ({
    id: `${hit.kind}-${hit.id}`,
    label: hit.title,
    hint: hit.kind === "issue" ? (hit.key ?? "Issue") : "Doc",
    group: hit.kind === "issue" ? "Issues" : "Documents",
    icon: hit.kind === "issue" ? <Circle className={ICON} /> : <FileText className={ICON} />,
    onSelect: () => router.push(hit.kind === "doc" ? `/docs/${hit.id}` : `/issues/${hit.key ?? hit.id}`),
  }));

  const items = [...commands, ...results];
  const groups = new Map<string, MenuItem[]>();
  for (const item of items) groups.set(item.group, [...(groups.get(item.group) ?? []), item]);
  const [active, setActive] = useState("");
  const firstId = items[0]?.id ?? "";
  const signature = items.map((item) => item.id).join("|");

  // cmdk does not re-select when the list is replaced from outside, so keep the first row highlighted ourselves.
  useEffect(() => {
    setActive(firstId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="top-[16%] w-[min(620px,calc(100vw-2rem))] gap-0 overflow-hidden rounded-xl border-white/[0.1] bg-surface-hover p-0 shadow-2xl"
      >
        <DialogTitle className="sr-only">Command menu</DialogTitle>
        <Command shouldFilter={false} loop value={active} onValueChange={setActive} className="max-h-[460px] rounded-none bg-transparent">
          <CommandInput autoFocus value={query} onValueChange={setQuery} placeholder="Type a command or search issues and documents…" className="h-11 px-1 text-[14px] placeholder:text-muted-foreground" />
          <CommandList className="max-h-[380px] p-1.5">
            <CommandEmpty className="py-8 text-[13px]">{searching ? "Searching…" : "No results."}</CommandEmpty>
            {[...groups.entries()].map(([group, rows]) => (
              <CommandGroup key={group} heading={group}>
                {rows.map((item) => (
                  <CommandItem
                    key={item.id}
                    value={item.id}
                    onSelect={() => {
                      onOpenChange(false);
                      item.onSelect();
                    }}
                    className="h-9 gap-2.5 rounded-lg px-2.5 text-[13px] aria-selected:bg-white/[0.07] aria-selected:text-foreground"
                  >
                    <span className="flex w-4 shrink-0 items-center justify-center text-muted-foreground">{item.icon}</span>
                    {item.hint ? <span className="w-16 shrink-0 truncate font-mono text-[11px] text-muted-foreground">{item.hint}</span> : null}
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.shortcut ? <kbd className="shrink-0 rounded border border-white/[0.1] bg-white/[0.05] px-1.5 py-0.5 font-sans text-[11px] text-muted-foreground">{item.shortcut}</kbd> : null}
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
