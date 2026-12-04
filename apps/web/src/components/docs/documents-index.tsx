"use client";

import { createDocAction, updateDocScopeAction } from "@/lib/actions";
import { Emoji, cn, toast } from "@cline/ui";
import { ChevronDown, FileText, MoreHorizontal, Pin, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Crumb, IconButton, PillTab, SubHeader, TopBar, ghostButtonClass, shortDate } from "@/components/linear/chrome";
import { DocVisibilityPicker, type ScopeTeam } from "@/components/docs/doc-visibility-picker";

export type DocumentRow = {
  id: string;
  title: string;
  icon: string | null;
  updatedAt: string;
  createdAt: string | null;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  projectIcon: string | null;
  teamId: string | null;
  teamName: string | null;
  teamColor: string | null;
  teamKey: string | null;
};

const PIN_KEY = "cline.docs.pinned.v1";
const BANNER_KEY = "cline.docs.pin-banner-dismissed.v1";
const GRID = "grid grid-cols-[16px_minmax(0,1fr)_220px_160px] items-center justify-items-start gap-x-3";

export function DocumentsIndex({ tab, docs, teams = [] }: { tab: "recent" | "mine" | "shared"; docs: DocumentRow[]; teams?: ScopeTeam[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [pinned, setPinned] = useState<string[]>([]);
  const [bannerHidden, setBannerHidden] = useState(true);
  const [choosing, setChoosing] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [scopes, setScopes] = useState<Record<string, Pick<DocumentRow, "teamId" | "teamName" | "teamColor" | "teamKey" | "projectId" | "projectName" | "projectColor" | "projectIcon">>>({});
  const [filter, setFilter] = useState("");

  useEffect(() => {
    try {
      setPinned(JSON.parse(window.localStorage.getItem(PIN_KEY) ?? "[]") as string[]);
      setBannerHidden(window.localStorage.getItem(BANNER_KEY) === "1");
    } catch {
      setBannerHidden(false);
    }
  }, []);

  function savePins(next: string[]) {
    setPinned(next);
    window.localStorage.setItem(PIN_KEY, JSON.stringify(next));
  }

  function startChoosing() {
    setSelected(pinned);
    setChoosing(true);
  }

  function cancelChoosing() {
    setChoosing(false);
    setSelected([]);
  }

  function pinSelected() {
    savePins(selected);
  }

  function doneChoosing() {
    savePins(selected);
    setChoosing(false);
  }

  function toggleSelected(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  const visibleDocs = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return docs;
    return docs.filter((doc) => `${doc.title} ${doc.projectName ?? ""} ${doc.teamName ?? ""}`.toLowerCase().includes(needle));
  }, [docs, filter]);
  const sorted = useMemo(() => [...visibleDocs].sort((a, b) => (a.title || "Untitled").localeCompare(b.title || "Untitled", undefined, { numeric: true, sensitivity: "base" })), [visibleDocs]);
  const recent = useMemo(() => [...visibleDocs].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)), [visibleDocs]);
  const groups = useMemo(() => {
    if (tab !== "recent") return [{ label: "Name", rows: sorted }];
    const order = ["Today", "Yesterday", "Previous 7 days", "Older"];
    const buckets = new Map<string, DocumentRow[]>();
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    for (const doc of recent) {
      const edited = new Date(doc.updatedAt);
      const day = new Date(edited.getFullYear(), edited.getMonth(), edited.getDate());
      const diff = Math.round((start.getTime() - day.getTime()) / 86_400_000);
      const label = diff <= 0 ? "Today" : diff === 1 ? "Yesterday" : diff < 7 ? "Previous 7 days" : "Older";
      const rows = buckets.get(label) ?? [];
      rows.push(doc);
      buckets.set(label, rows);
    }
    return order.filter((label) => buckets.has(label)).map((label) => ({ label, rows: buckets.get(label) ?? [] }));
  }, [recent, sorted, tab]);
  const pinnedDocs = pinned.map((id) => docs.find((doc) => doc.id === id)).filter((doc): doc is DocumentRow => Boolean(doc));

  function resolve(doc: DocumentRow): DocumentRow {
    return scopes[doc.id] ? { ...doc, ...scopes[doc.id] } : doc;
  }

  async function changeScope(doc: DocumentRow, team: ScopeTeam | null) {
    const next = {
      teamId: team?.id ?? null,
      teamName: team?.name ?? null,
      teamColor: team?.color ?? null,
      teamKey: team?.key ?? null,
      projectId: null,
      projectName: null,
      projectColor: null,
      projectIcon: null,
    };
    setScopes((current) => ({ ...current, [doc.id]: next }));
    try {
      await updateDocScopeAction(doc.id, team?.id ?? null);
      router.refresh();
    } catch (error) {
      setScopes((current) => {
        const copy = { ...current };
        delete copy[doc.id];
        return copy;
      });
      throw error;
    }
  }

  function create() {
    setPending(true);
    void createDocAction("Untitled", null, null)
      .then((doc) => router.push(`/docs/${doc.id}`))
      .catch((error: unknown) => toast("Could not create document", error instanceof Error ? error.message : undefined))
      .finally(() => setPending(false));
  }

  return (
    <section className="flex min-h-full flex-col text-[13px]">
      <TopBar
        actions={
          <button type="button" className={ghostButtonClass} disabled={pending} onClick={create}>
            <Plus />
            New document
          </button>
        }
      >
        <Crumb current>Documents</Crumb>
        <IconButton label="Document options" className="h-6 w-6 [&_svg]:h-3.5 [&_svg]:w-3.5">
          <MoreHorizontal />
        </IconButton>
      </TopBar>
      <SubHeader
        actions={
          <label className="flex h-7 items-center gap-1.5 rounded-md border border-white/[0.08] px-2 text-muted-foreground">
            <Search className="h-3.5 w-3.5" />
            <input
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="Find a document"
              aria-label="Find a document"
              className="w-40 bg-transparent text-[12px] text-foreground outline-none placeholder:text-muted-foreground"
            />
          </label>
        }
      >
        <PillTab href="/docs" active={tab === "recent"}>
          Recent
        </PillTab>
        <PillTab href="/docs?tab=mine" active={tab === "mine"}>
          My documents
        </PillTab>
        <PillTab href="/docs?tab=shared" active={tab === "shared"}>
          Shared with me
        </PillTab>
      </SubHeader>

      {choosing ? (
        <div className="mx-4 mt-3 flex items-center gap-3 rounded-lg border border-border bg-card/50 px-4 py-2.5">
          <Pin className="h-4 w-4 shrink-0 text-muted-foreground" />
          <p className="font-medium">Select documents to pin</p>
          <span className="text-[12px] text-muted-foreground">
            {selected.length} selected
          </span>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              disabled={selected.length === 0}
              onClick={pinSelected}
              className="h-7 rounded-md bg-[#5e6ad2] px-2.5 text-[12px] text-white hover:bg-[#6b76e0] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Pin selected
            </button>
            <button type="button" onClick={doneChoosing} className="h-7 rounded-md border border-border/80 px-2.5 text-[12px] hover:bg-accent">
              Done
            </button>
            <button type="button" onClick={cancelChoosing} className="h-7 rounded-md border border-border/80 px-2.5 text-[12px] hover:bg-accent">
              Cancel
            </button>
          </div>
        </div>
      ) : pinnedDocs.length > 0 ? (
        <div className="flex flex-wrap gap-2 border-b border-border/70 px-4 py-3">
          {pinnedDocs.map((doc) => (
            <div key={doc.id} className="group flex h-16 w-52 flex-col justify-between rounded-lg border border-border/70 bg-card/40 px-3 py-2 hover:bg-accent/50">
              <Link href={`/docs/${doc.id}`} className="flex min-w-0 items-center gap-2">
                {doc.icon ? <Emoji value={doc.icon} className="text-[13px] leading-none" /> : <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                <span className="truncate font-medium">{doc.title || "Untitled"}</span>
              </Link>
              <div className="flex items-center justify-between text-[12px] text-muted-foreground">
                <span>Edited {shortDate(doc.updatedAt)}</span>
                <button type="button" aria-label="Unpin" onClick={() => savePins(pinned.filter((id) => id !== doc.id))} className="opacity-0 hover:text-foreground group-hover:opacity-100">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : !bannerHidden && docs.length > 0 ? (
        <div className="mx-4 mt-3 flex items-center gap-3 rounded-lg border border-dashed border-border px-4 py-3">
          <Pin className="h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">Pinned documents will show up here</p>
            <p className="text-[12px] text-muted-foreground">Keep the documents you go back to most at the top</p>
          </div>
          <button type="button" className="h-7 rounded-md border border-border/80 px-2.5 text-[12px] hover:bg-accent" onClick={() => savePins(recent.slice(0, 5).map((doc) => doc.id))}>
            Pin 5 most recent
          </button>
          <button type="button" className="h-7 rounded-md border border-border/80 px-2.5 text-[12px] hover:bg-accent" onClick={startChoosing}>
            Choose documents
          </button>
          <IconButton
            label="Dismiss"
            onClick={() => {
              setBannerHidden(true);
              window.localStorage.setItem(BANNER_KEY, "1");
            }}
          >
            <X />
          </IconButton>
        </div>
      ) : null}

      <div className="mt-2 overflow-x-auto">
        <div className="min-w-[700px]">
          <div className={cn(GRID, "h-8 border-b border-border/70 px-4 text-[12px] text-muted-foreground")}>
            <span className="size-4" aria-hidden />
            <span>Name</span>
            <span>Visibility</span>
            <span>Last activity</span>
          </div>
          {visibleDocs.length === 0 ? <p className="px-10 py-10 text-muted-foreground">{filter.trim() ? "No documents match" : tab === "shared" ? "No documents have been shared with you" : "No documents"}</p> : null}
          {groups.map((group) => (
            <div key={group.label}>
              <button
                type="button"
                onClick={() => setCollapsed((current) => ({ ...current, [group.label]: !current[group.label] }))}
                className="flex h-8 w-full items-center gap-2 border-b border-border/40 bg-card/30 px-4 text-left text-[13px] hover:bg-accent/40"
              >
                <ChevronDown className={cn("h-3 w-3 text-muted-foreground transition-transform", collapsed[group.label] && "-rotate-90")} />
                <span className="font-medium">{group.label}</span>
                <span className="text-muted-foreground">{group.rows.length}</span>
              </button>
              {collapsed[group.label]
                ? null
                : group.rows.map((raw) => {
                    const doc = resolve(raw);
                    const created = doc.createdAt && Math.abs(new Date(doc.updatedAt).getTime() - new Date(doc.createdAt).getTime()) < 60_000;
                    const isSelected = selected.includes(doc.id);
                    const name = (
                      <span className="flex min-w-0 items-center gap-2.5">
                        {doc.icon ? <Emoji value={doc.icon} className="text-[13px] leading-none" /> : <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                        <span className="min-w-0 truncate font-medium text-foreground">{doc.title || "Untitled"}</span>
                      </span>
                    );
                    return (
                      <div
                        key={doc.id}
                        data-doc-row={doc.id}
                        data-selected={isSelected ? "true" : "false"}
                        onClick={choosing ? () => toggleSelected(doc.id) : undefined}
                        className={cn(
                          GRID,
                          "group h-9 border-b border-border/40 px-4 hover:bg-accent/50",
                          choosing && "cursor-pointer",
                          choosing && isSelected && "bg-[#5e6ad2]/10 hover:bg-[#5e6ad2]/15",
                        )}
                      >
                        {choosing ? (
                          <input
                            type="checkbox"
                            aria-label={`Select ${doc.title || "Untitled"}`}
                            checked={isSelected}
                            onClick={(event) => event.stopPropagation()}
                            onChange={() => toggleSelected(doc.id)}
                            className="h-4 w-4 shrink-0 justify-self-start accent-[#5e6ad2]"
                          />
                        ) : (
                          <span className="size-4 justify-self-start" aria-hidden />
                        )}
                        {choosing ? (
                          name
                        ) : (
                          <Link href={`/docs/${doc.id}`} className="flex min-w-0 max-w-full items-center">
                            {name}
                          </Link>
                        )}
                        <div className="min-w-0 max-w-full" onClick={(event) => event.stopPropagation()}>
                          <DocVisibilityPicker
                            teamId={doc.teamId}
                            teamName={doc.teamName}
                            teamColor={doc.teamColor}
                            teamKey={doc.teamKey}
                            projectName={doc.projectName}
                            projectColor={doc.projectColor}
                            projectIcon={doc.projectIcon}
                            teams={teams}
                            onSelect={(team) => changeScope(doc, team)}
                          />
                        </div>
                        <span className="text-muted-foreground">{created ? `Created on ${shortDate(doc.createdAt)}` : `Edited on ${shortDate(doc.updatedAt)}`}</span>
                      </div>
                    );
                  })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
