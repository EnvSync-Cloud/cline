"use client";

import { createDocAction } from "@/lib/actions";
import { Emoji, cn, toast } from "@cline/ui";
import { ChevronDown, FileText, ListFilter, MoreHorizontal, Pin, Plus, SlidersHorizontal, Users, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Crumb, IconButton, PillTab, SubHeader, TopBar, ghostButtonClass, shortDate } from "@/components/linear/chrome";
import { ProjectGlyph } from "@/components/linear/glyphs";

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
  teamName: string | null;
  teamColor: string | null;
};

const PIN_KEY = "cline.docs.pinned.v1";
const BANNER_KEY = "cline.docs.pin-banner-dismissed.v1";
const GRID = "grid grid-cols-[minmax(260px,1fr)_220px_160px] items-center gap-4";

function bucket(iso: string): string {
  const now = new Date();
  const date = new Date(iso);
  const startOfDay = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  const weekday = (now.getDay() + 6) % 7;
  if (days <= weekday) return "This week";
  if (days <= weekday + 7) return "Last week";
  if (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth()) return "This month";
  return date.toLocaleString("en-US", { month: "long", ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}

export function DocumentsIndex({ tab, docs }: { tab: "recent" | "mine" | "shared"; docs: DocumentRow[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [pinned, setPinned] = useState<string[]>([]);
  const [bannerHidden, setBannerHidden] = useState(true);
  const [choosing, setChoosing] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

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

  const sorted = useMemo(() => [...docs].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)), [docs]);
  const groups = useMemo(() => {
    const out: { label: string; rows: DocumentRow[] }[] = [];
    for (const doc of sorted) {
      const label = bucket(doc.updatedAt);
      const last = out[out.length - 1];
      if (last?.label === label) last.rows.push(doc);
      else out.push({ label, rows: [doc] });
    }
    return out;
  }, [sorted]);
  const pinnedDocs = pinned.map((id) => docs.find((doc) => doc.id === id)).filter((doc): doc is DocumentRow => Boolean(doc));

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
          <>
            <IconButton label="Filter">
              <ListFilter />
            </IconButton>
            <IconButton label="Display options">
              <SlidersHorizontal />
            </IconButton>
          </>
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

      {pinnedDocs.length > 0 ? (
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
          <button type="button" className="h-7 rounded-md border border-border/80 px-2.5 text-[12px] hover:bg-accent" onClick={() => savePins(sorted.slice(0, 5).map((doc) => doc.id))}>
            Pin 5 most recent
          </button>
          <button type="button" className="h-7 rounded-md border border-border/80 px-2.5 text-[12px] hover:bg-accent" onClick={() => setChoosing((value) => !value)}>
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
            <span className="pl-6">Name</span>
            <span>Visibility</span>
            <span>Last activity</span>
          </div>
          {docs.length === 0 ? <p className="px-10 py-10 text-muted-foreground">{tab === "shared" ? "No documents have been shared with you" : "No documents"}</p> : null}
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
                : group.rows.map((doc) => {
                    const created = doc.createdAt && Math.abs(new Date(doc.updatedAt).getTime() - new Date(doc.createdAt).getTime()) < 60_000;
                    return (
                      <div key={doc.id} className={cn(GRID, "group h-9 border-b border-border/40 px-4 hover:bg-accent/50")}>
                        <Link href={`/docs/${doc.id}`} className="flex min-w-0 items-center gap-2.5 pl-1">
                          {choosing ? (
                            <input
                              type="checkbox"
                              checked={pinned.includes(doc.id)}
                              onClick={(event) => event.stopPropagation()}
                              onChange={(event) => {
                                event.stopPropagation();
                                savePins(pinned.includes(doc.id) ? pinned.filter((id) => id !== doc.id) : [...pinned, doc.id]);
                              }}
                              className="h-3.5 w-3.5 accent-[#5e6ad2]"
                            />
                          ) : null}
                          {doc.icon ? <Emoji value={doc.icon} className="text-[13px] leading-none" /> : <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                          <span className="truncate font-medium text-foreground">{doc.title || "Untitled"}</span>
                        </Link>
                        <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
                          {doc.projectName ? (
                            <>
                              <ProjectGlyph icon={doc.projectIcon} color={doc.projectColor} size={13} />
                              <span className="truncate text-foreground/90">{doc.projectName}</span>
                            </>
                          ) : doc.teamName ? (
                            <>
                              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: doc.teamColor ?? "#8a8f98" }} />
                              <span className="truncate text-foreground/90">{doc.teamName}</span>
                            </>
                          ) : (
                            <>
                              <Users className="h-3.5 w-3.5" />
                              <span className="truncate">Workspace</span>
                            </>
                          )}
                        </span>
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
