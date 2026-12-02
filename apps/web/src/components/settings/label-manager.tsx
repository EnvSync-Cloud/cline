"use client";

import { archiveLabelAction, createLabelRecordAction, deleteLabelAction, mergeLabelsAction, updateLabelAction } from "@/lib/actions";
import type { LabelRecord } from "@cline/db";
import { Dialog, DialogContent, DialogDescription, DialogTitle, cn, toast } from "@cline/ui";
import { Archive, ArchiveRestore, ChevronRight, FolderInput, GitMerge, Palette, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useMemo, useState } from "react";
import { settingsButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";
import { ColorPicker, LABEL_COLORS, PropertyPill, RowMenu, SettingsEmpty, SettingsList, SettingsSearch, SettingsShell, relativeDate, settingsGhostButtonClass } from "./settings-kit";

type Draft = { id: string | null; name: string; description: string; color: string; parentId: string; group: boolean };
type Meta = { createdAt: Record<string, string>; projectUsage: Record<string, number> };

const COLS = "grid grid-cols-[minmax(0,2.2fr)_minmax(0,2fr)_96px_72px_88px_36px] items-center gap-3";

export function LabelManager({
  labels,
  scope = "issue",
  meta = { createdAt: {}, projectUsage: {} },
  teams = [],
  title,
  description,
}: {
  labels: LabelRecord[];
  scope?: "issue" | "project";
  meta?: Meta;
  teams?: { id: string; name: string }[];
  title?: string;
  description?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [merge, setMerge] = useState<LabelRecord | null>(null);
  const [mergeTarget, setMergeTarget] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [showArchived, setShowArchived] = useState(false);
  const [pending, setPending] = useState(false);

  const active = useMemo(() => labels.filter((label) => !label.archivedAt), [labels]);
  const archived = useMemo(() => labels.filter((label) => label.archivedAt), [labels]);
  const childrenOf = useMemo(() => {
    const map = new Map<string, LabelRecord[]>();
    for (const label of active) if (label.parentId && active.some((item) => item.id === label.parentId)) map.set(label.parentId, [...(map.get(label.parentId) ?? []), label]);
    return map;
  }, [active]);
  const roots = active.filter((label) => !label.parentId || !active.some((item) => item.id === label.parentId)).sort((a, b) => a.name.localeCompare(b.name));
  const groupCandidates = roots;
  const q = query.trim().toLowerCase();
  const matches = (label: LabelRecord) => !q || label.name.toLowerCase().includes(q) || label.description.toLowerCase().includes(q);
  const visibleRoots = roots.filter((label) => matches(label) || (childrenOf.get(label.id) ?? []).some(matches));
  const usageOf = (label: LabelRecord) => (scope === "project" ? meta.projectUsage[label.id] ?? 0 : label.usageCount);
  const teamName = (id: string | null) => (id ? teams.find((team) => team.id === id)?.name ?? "Team" : "Workspace");

  async function run(work: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await work();
      toast(ok);
      router.refresh();
      return true;
    } catch (cause) {
      toast("Could not save", cause instanceof Error ? cause.message : "Could not save the label");
      return false;
    } finally {
      setPending(false);
    }
  }

  const open = (init: Partial<Draft>) => setDraft({ id: null, name: "", description: "", color: LABEL_COLORS[active.length % LABEL_COLORS.length] ?? "#5e6ad2", parentId: "", group: false, ...init });
  const edit = (label: LabelRecord) => open({ id: label.id, name: label.name, description: label.description, color: label.color, parentId: label.parentId ?? "", group: childrenOf.has(label.id) });

  async function submit() {
    if (!draft || !draft.name.trim()) return;
    const input = { name: draft.name.trim(), description: draft.description, color: draft.color, parentId: draft.group ? null : draft.parentId || null };
    const ok = await run(
      () => (draft.id ? updateLabelAction({ id: draft.id, ...input }) : createLabelRecordAction({ ...input, scope })),
      draft.id ? "Label updated" : draft.group ? "Group created" : "Label created",
    );
    if (ok) setDraft(null);
  }

  function rowActions(label: LabelRecord) {
    const isGroup = childrenOf.has(label.id);
    return [
      { label: "Edit", icon: <Pencil />, onSelect: () => edit(label) },
      { label: "Change color", icon: <Palette />, onSelect: () => edit(label) },
      ...(!isGroup ? [{ label: "Move to group", icon: <FolderInput />, onSelect: () => edit(label) }] : []),
      { label: "Merge into…", icon: <GitMerge />, onSelect: () => { setMerge(label); setMergeTarget(""); } },
      { label: label.archivedAt ? "Unarchive" : "Archive", icon: label.archivedAt ? <ArchiveRestore /> : <Archive />, separator: true, onSelect: () => void run(() => archiveLabelAction(label.id, !label.archivedAt), label.archivedAt ? "Label restored" : "Label archived") },
      { label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => { if (window.confirm(`Delete “${label.name}”? It is removed from every ${scope}.`)) void run(() => deleteLabelAction(label.id), "Label deleted"); } },
    ];
  }

  function renderRow(label: LabelRecord, depth: number, group?: { count: number; collapsed: boolean }) {
    return (
      <div key={label.id} className={cn(COLS, "group h-[38px] border-t border-surface-hover px-3 text-[13px] first:border-t-0 hover:bg-white/[0.02]")} onDoubleClick={() => edit(label)}>
        <div className="flex min-w-0 items-center gap-2" style={{ paddingLeft: depth * 22 }}>
          {group ? (
            <button
              type="button"
              aria-label={group.collapsed ? "Expand group" : "Collapse group"}
              className="-ml-1 flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-white/[0.06]"
              onClick={() => setCollapsed((current) => { const next = new Set(current); if (next.has(label.id)) next.delete(label.id); else next.add(label.id); return next; })}
            >
              <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", group.collapsed ? "" : "rotate-90")} />
            </button>
          ) : null}
          <span className={"h-2.5 w-2.5 shrink-0 rounded-full"} style={{ background: label.color, ...(group ? { boxShadow: `0 0 0 2px ${label.color}33` } : {}) }} />
          <span className={cn("truncate", group ? "font-medium text-ink" : "text-ink")}>{label.name}</span>
          {group ? <span className="text-[12px] text-ink-faint">{group.count}</span> : null}
          {label.archivedAt ? <span className="rounded-full border border-line-strong px-1.5 text-[11px] text-ink-muted">Archived</span> : null}
        </div>
        <span className="truncate text-ink-muted">{label.description || ""}</span>
        <span className="truncate text-ink-muted">{teamName(label.teamId)}</span>
        <span className="tabular-nums text-ink-muted">{usageOf(label)}</span>
        <span className="text-ink-muted">{relativeDate(meta.createdAt[label.id])}</span>
        <div className="flex justify-end">
          <RowMenu actions={rowActions(label)} label={`${label.name} actions`} />
        </div>
      </div>
    );
  }

  const noun = scope === "project" ? "project labels" : "labels";
  const usageCol = scope === "project" ? "Projects" : "Issues";

  return (
    <SettingsShell
      wide
      title={title ?? (scope === "project" ? "Project labels" : "Issue labels")}
      description={description ?? (scope === "project" ? "Labels that organize projects across the workspace." : "Workspace labels can be used on any issue in any team.")}
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <SettingsSearch value={query} onChange={setQuery} placeholder="Filter by name..." />
          <div className="flex items-center gap-2">
            <button type="button" className={settingsButtonClass} onClick={() => open({ group: true })}>
              New group
            </button>
            <button type="button" className={settingsPrimaryButtonClass} onClick={() => open({})}>
              <Plus /> New label
            </button>
          </div>
        </div>

        {draft && !draft.id ? (
          <form
            className="flex items-center gap-2 rounded-[8px] border border-line-strong bg-surface-raised p-2"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <ColorPicker value={draft.color} onChange={(color) => setDraft({ ...draft, color })} />
            <input autoFocus required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder={draft.group ? "Group name" : "Label name"} aria-label="Label name" className={cn(settingsInputClass, "w-48")} />
            <input value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Description (optional)" aria-label="Description" className={cn(settingsInputClass, "min-w-0 flex-1")} />
            {!draft.group ? (
              <PropertyPill
                placeholder="No group"
                value={draft.parentId}
                options={[{ value: "", label: "No group" }, ...groupCandidates.map((label) => ({ value: label.id, label: label.name, icon: <span className="h-2 w-2 rounded-full" style={{ background: label.color }} /> }))]}
                onChange={(parentId) => setDraft({ ...draft, parentId })}
              />
            ) : null}
            <button type="button" className={settingsGhostButtonClass} onClick={() => setDraft(null)}>
              Cancel
            </button>
            <button type="submit" className={settingsPrimaryButtonClass} disabled={pending || !draft.name.trim()}>
              {draft.group ? "Create group" : "Create label"}
            </button>
          </form>
        ) : null}

        <SettingsList>
          <div className={cn(COLS, "h-[34px] border-b border-surface-hover px-3 text-[12px] text-ink-faint")}>
            <span>Name</span>
            <span>Description</span>
            <span>Used in</span>
            <span>{usageCol}</span>
            <span>Created</span>
            <span />
          </div>
          {visibleRoots.length === 0 ? (
            <SettingsEmpty
              title={q ? "No labels match your filter" : `No ${noun} yet`}
              description={q ? "Try a different name, or clear the filter." : `Create ${noun} to categorize ${scope === "project" ? "projects" : "issues"}. Group related labels to keep them tidy.`}
              action={
                q ? (
                  <button type="button" className={settingsButtonClass} onClick={() => setQuery("")}>
                    Clear filter
                  </button>
                ) : (
                  <button type="button" className={settingsPrimaryButtonClass} onClick={() => open({})}>
                    <Plus /> New label
                  </button>
                )
              }
            />
          ) : (
            <div>
              {visibleRoots.map((label) => {
                const kids = (childrenOf.get(label.id) ?? []).filter((child) => matches(child) || matches(label)).sort((a, b) => a.name.localeCompare(b.name));
                const isGroup = childrenOf.has(label.id);
                const isCollapsed = collapsed.has(label.id) && !q;
                return (
                  <Fragment key={label.id}>
                    {renderRow(label, 0, isGroup ? { count: childrenOf.get(label.id)!.length, collapsed: isCollapsed } : undefined)}
                    {!isCollapsed ? kids.map((child) => renderRow(child, 1)) : null}
                  </Fragment>
                );
              })}
            </div>
          )}
        </SettingsList>

        {archived.length > 0 ? (
          <div>
            <button type="button" className={cn(settingsGhostButtonClass, "-ml-2")} onClick={() => setShowArchived((value) => !value)}>
              <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", showArchived ? "rotate-90" : "")} />
              {archived.length} archived {archived.length === 1 ? "label" : "labels"}
            </button>
            {showArchived ? (
              <SettingsList className="mt-2">
                {archived.map((label) => renderRow(label, 0))}
              </SettingsList>
            ) : null}
          </div>
        ) : null}
      </div>

      <Dialog open={Boolean(draft?.id)} onOpenChange={(next) => (!next ? setDraft(null) : null)}>
        <DialogContent className="w-[min(440px,calc(100vw-2rem))] rounded-[10px] border-line-strong bg-surface-hover p-0">
          {draft?.id ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <div className="px-4 pb-2 pt-4">
                <DialogTitle className="text-[14px] font-medium">{draft.group ? "Edit label group" : "Edit label"}</DialogTitle>
                <DialogDescription className="mt-0.5 text-[12px] text-ink-muted">Changes apply everywhere this label is used.</DialogDescription>
              </div>
              <div className="flex flex-col gap-2 px-4 py-2">
                <div className="flex items-center gap-2">
                  <ColorPicker value={draft.color} onChange={(color) => setDraft({ ...draft, color })} />
                  <input autoFocus required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} aria-label="Label name" className={cn(settingsInputClass, "flex-1")} />
                </div>
                <input value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Description (optional)" aria-label="Description" className={settingsInputClass} />
                {!draft.group ? (
                  <div className="flex items-center gap-2 text-[12px] text-ink-muted">
                    Group
                    <PropertyPill
                      placeholder="No group"
                      value={draft.parentId}
                      options={[{ value: "", label: "No group" }, ...groupCandidates.filter((label) => label.id !== draft.id).map((label) => ({ value: label.id, label: label.name, icon: <span className="h-2 w-2 rounded-full" style={{ background: label.color }} /> }))]}
                      onChange={(parentId) => setDraft({ ...draft, parentId })}
                    />
                  </div>
                ) : null}
              </div>
              <div className="mt-2 flex justify-end gap-2 border-t border-line px-4 py-3">
                <button type="button" className={settingsGhostButtonClass} onClick={() => setDraft(null)}>
                  Cancel
                </button>
                <button type="submit" className={settingsPrimaryButtonClass} disabled={pending || !draft.name.trim()}>
                  Save
                </button>
              </div>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(merge)} onOpenChange={(next) => (!next ? setMerge(null) : null)}>
        <DialogContent className="w-[min(420px,calc(100vw-2rem))] rounded-[10px] border-line-strong bg-surface-hover p-0">
          {merge ? (
            <div>
              <div className="px-4 pb-2 pt-4">
                <DialogTitle className="text-[14px] font-medium">Merge “{merge.name}”</DialogTitle>
                <DialogDescription className="mt-0.5 text-[12px] text-ink-muted">
                  Everything labeled “{merge.name}” moves to the label you pick, then “{merge.name}” is removed.
                </DialogDescription>
              </div>
              <div className="flex items-center gap-2 px-4 py-2 text-[12px] text-ink-muted">
                Into
                <PropertyPill
                  searchable
                  placeholder="Choose a label"
                  value={mergeTarget}
                  options={active.filter((label) => label.id !== merge.id).map((label) => ({ value: label.id, label: label.name, icon: <span className="h-2 w-2 rounded-full" style={{ background: label.color }} /> }))}
                  onChange={setMergeTarget}
                />
              </div>
              <div className="mt-2 flex justify-end gap-2 border-t border-line px-4 py-3">
                <button type="button" className={settingsGhostButtonClass} onClick={() => setMerge(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className={settingsPrimaryButtonClass}
                  disabled={pending || !mergeTarget}
                  onClick={() => void run(() => mergeLabelsAction(merge.id, mergeTarget), "Labels merged").then((ok) => ok && setMerge(null))}
                >
                  Merge labels
                </button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </SettingsShell>
  );
}
