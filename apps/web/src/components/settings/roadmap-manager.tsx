"use client";

import { ProjectGlyph } from "@/components/linear/glyphs";
import { setRoadmapVisibilityAction, updateRoadmapAction } from "@/lib/actions";
import type { PublicRoadmapRecord } from "@cline/db";
import { cn, toast } from "@cline/ui";
import { Copy, ExternalLink, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { SettingsRow, SettingsSection, SettingsSwitch, settingsButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";
import { SettingsShell, settingsTextareaClass } from "./settings-kit";

export type RoadmapProjectOption = {
  id: string;
  name: string;
  icon: string | null;
  color: string;
  publicOnRoadmap: boolean;
};

export function RoadmapManager({
  roadmap,
  projects,
  isAdmin,
}: {
  roadmap: PublicRoadmapRecord;
  projects: RoadmapProjectOption[];
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [slug, setSlug] = useState(roadmap.slug);
  const [title, setTitle] = useState(roadmap.title);
  const [summary, setSummary] = useState(roadmap.summary);
  const [published, setPublished] = useState(roadmap.published);
  const [pending, setPending] = useState(false);
  const [origin, setOrigin] = useState("");
  const [selectedIds, setSelectedIds] = useState(() => new Set(projects.filter((project) => project.publicOnRoadmap).map((project) => project.id)));
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const searchRef = useRef<HTMLDivElement>(null);
  useEffect(() => setOrigin(window.location.origin), []);
  useEffect(() => {
    setSelectedIds(new Set(projects.filter((project) => project.publicOnRoadmap).map((project) => project.id)));
  }, [projects]);
  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!searchRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  const dirty = slug !== roadmap.slug || title !== roadmap.title || summary !== roadmap.summary || published !== roadmap.published;
  const publicUrl = `${origin}/p/${roadmap.slug}`;
  const selected = useMemo(
    () => projects.filter((project) => selectedIds.has(project.id)).sort((a, b) => a.name.localeCompare(b.name)),
    [projects, selectedIds],
  );
  const needle = query.trim().toLowerCase();
  const suggestions = useMemo(
    () =>
      projects
        .filter((project) => !selectedIds.has(project.id))
        .filter((project) => !needle || project.name.toLowerCase().includes(needle))
        .slice(0, 8),
    [needle, projects, selectedIds],
  );

  async function save() {
    setPending(true);
    try {
      await updateRoadmapAction({ slug, title, summary, published });
      toast(published ? "Roadmap published" : "Roadmap saved");
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  async function setProjectVisible(project: RoadmapProjectOption, visible: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (visible) next.add(project.id);
      else next.delete(project.id);
      return next;
    });
    if (visible) {
      setQuery("");
      setOpen(false);
    }
    try {
      await setRoadmapVisibilityAction({ kind: "project", id: project.id, visible });
      router.refresh();
    } catch (error) {
      setSelectedIds((current) => {
        const next = new Set(current);
        if (visible) next.delete(project.id);
        else next.add(project.id);
        return next;
      });
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    }
  }

  function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => Math.min(index + 1, Math.max(suggestions.length - 1, 0)));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
      return;
    }
    if (event.key === "Enter" && open && suggestions[activeIndex]) {
      event.preventDefault();
      if (isAdmin) void setProjectVisible(suggestions[activeIndex], true);
    }
  }

  return (
    <SettingsShell title="Roadmap" description="Publish a read-only public roadmap. Add projects below; initiatives and issues are published from their own views.">
      <SettingsSection title="Public page">
        <SettingsRow label="Title" description="Shown at the top of the public page">
          <input value={title} disabled={!isAdmin} onChange={(event) => setTitle(event.target.value)} aria-label="Title" className={cn(settingsInputClass, "w-[260px]")} />
        </SettingsRow>
        <SettingsRow label="URL slug" description="The address of the public page">
          <div className={cn(settingsInputClass, "flex w-[260px] items-center gap-0 px-0 focus-within:border-[#5e6ad2]")}>
            <span className="pl-2.5 text-[#6b6c72]">/p/</span>
            <input value={slug} disabled={!isAdmin} onChange={(event) => setSlug(event.target.value)} aria-label="Public slug" className="h-full min-w-0 flex-1 bg-transparent pr-2.5 outline-none" />
          </div>
        </SettingsRow>
        <div className="flex flex-col gap-1.5 px-4 py-3">
          <span className="text-[13px] font-medium text-foreground">Description</span>
          <textarea value={summary} disabled={!isAdmin} onChange={(event) => setSummary(event.target.value)} aria-label="Summary" rows={3} placeholder="What visitors should know about this roadmap…" className={settingsTextareaClass} />
        </div>
        <SettingsRow label="Published" description={published ? "Anyone with the link can view the roadmap" : "The public page is hidden"}>
          <SettingsSwitch label="Published" checked={published} disabled={!isAdmin} onCheckedChange={setPublished} />
        </SettingsRow>
        {roadmap.published ? (
          <SettingsRow label="Public link" description={publicUrl}>
            <button
              type="button"
              className={cn(settingsButtonClass, "h-7 px-2.5")}
              onClick={() => void navigator.clipboard.writeText(publicUrl).then(() => toast("Link copied"))}
            >
              <Copy /> Copy
            </button>
            <a href={`/p/${roadmap.slug}`} target="_blank" rel="noreferrer" className={cn(settingsButtonClass, "h-7 px-2.5")}>
              <ExternalLink /> Open
            </a>
          </SettingsRow>
        ) : null}
        {isAdmin ? (
          <div className="flex justify-end px-4 py-3">
            <button type="button" className={settingsPrimaryButtonClass} disabled={pending || !dirty} onClick={() => void save()}>
              Save
            </button>
          </div>
        ) : null}
      </SettingsSection>

      <SettingsSection title="Projects" description="Search and add projects to the public roadmap. Initiatives and issues stay private until you publish them from their own views.">
        <div ref={searchRef} className="relative px-4 py-3" data-roadmap-search>
          <div className={cn(settingsInputClass, "flex w-full items-center gap-2 px-2.5 focus-within:border-[#5e6ad2]")}>
            <Search className="h-3.5 w-3.5 shrink-0 text-[#6b6c72]" />
            <input
              value={query}
              disabled={!isAdmin}
              onChange={(event) => {
                setQuery(event.target.value);
                setOpen(true);
                setActiveIndex(0);
              }}
              onFocus={() => setOpen(true)}
              onKeyDown={onSearchKeyDown}
              placeholder="Search projects to add…"
              aria-label="Search projects to add"
              autoComplete="off"
              className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-[#6b6c72]"
            />
          </div>
          {open && isAdmin ? (
            <div
              role="listbox"
              aria-label="Projects to add"
              className="absolute left-4 right-4 z-20 mt-1.5 overflow-hidden rounded-[8px] border border-[#24252a] bg-[#1a1b1e] py-1 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
            >
              {suggestions.length === 0 ? (
                <p className="px-3 py-2.5 text-[13px] text-muted-foreground">
                  {projects.every((project) => selectedIds.has(project.id)) ? "All projects are already on the roadmap." : "No matching projects."}
                </p>
              ) : (
                suggestions.map((project, index) => (
                  <button
                    key={project.id}
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    data-roadmap-suggestion={project.id}
                    className={cn(
                      "flex h-8 w-full items-center gap-2 px-3 text-left text-[13px] text-foreground",
                      index === activeIndex ? "bg-[#23242a]" : "hover:bg-[#202126]",
                    )}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => void setProjectVisible(project, true)}
                  >
                    <ProjectGlyph icon={project.icon} color={project.color} size={14} />
                    <span className="truncate">{project.name}</span>
                  </button>
                ))
              )}
            </div>
          ) : null}
        </div>
        {selected.length === 0 ? (
          <p className="px-4 py-4 text-[13px] text-muted-foreground" data-roadmap-empty>
            No projects added yet. Search above to add one to the public roadmap.
          </p>
        ) : (
          selected.map((project) => (
            <div key={project.id} className="flex h-[44px] items-center justify-between gap-4 px-4" data-roadmap-project-row={project.id}>
              <div className="flex min-w-0 items-center gap-2.5">
                <ProjectGlyph icon={project.icon} color={project.color} size={16} />
                <span className="truncate text-[13px] text-foreground">{project.name}</span>
              </div>
              {isAdmin ? (
                <button
                  type="button"
                  aria-label={`Remove ${project.name} from roadmap`}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[#6b6c72] transition-colors hover:bg-[#222327] hover:text-[#e6e6e8]"
                  onClick={() => void setProjectVisible(project, false)}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          ))
        )}
      </SettingsSection>
    </SettingsShell>
  );
}
