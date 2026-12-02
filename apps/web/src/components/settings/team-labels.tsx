"use client";

import { archiveLabelAction, deleteLabelAction, updateLabelAction } from "@/lib/actions";
import { createTeamLabelAction } from "@/lib/actions/team-settings";
import type { LabelRecord } from "@cline/db";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, toast } from "@cline/ui";
import { ArrowDown, Search, SlidersHorizontal, LayoutList } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { settingsButtonClass, settingsDangerButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";
import { TeamSubpage, type TeamLite } from "./team-settings-ui";

const COLORS = ["#5e6ad2", "#4cb782", "#f2c94c", "#eb5757", "#56b6c2", "#c678dd", "#f2994a", "#8a8f98"];

type Draft = { id: string | null; name: string; description: string; color: string; parentId: string; group: boolean };

export function TeamLabels({ team, labels, inheritedCount }: { team: TeamLite; labels: LabelRecord[]; inheritedCount: number }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const active = labels.filter((label) => !label.archivedAt);
  const groups = active.filter((label) => active.some((other) => other.parentId === label.id));

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = (label: LabelRecord) => !needle || label.name.toLowerCase().includes(needle) || label.description.toLowerCase().includes(needle);
    const top = active.filter((label) => !label.parentId || !active.some((other) => other.id === label.parentId));
    return top.flatMap((label) => {
      const kids = active.filter((child) => child.parentId === label.id);
      const shownKids = kids.filter(matches);
      if (!matches(label) && shownKids.length === 0) return [];
      return [{ label, depth: 0 }, ...shownKids.map((child) => ({ label: child, depth: 1 }))];
    });
  }, [active, query]);

  const open = (init: Partial<Draft>) => setDraft({ id: null, name: "", description: "", color: COLORS[active.length % COLORS.length] ?? "#5e6ad2", parentId: "", group: false, ...init });

  async function run(task: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await task();
      toast(ok);
      setDraft(null);
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <TeamSubpage
      team={team}
      wide
      title="Team issue labels"
      actions={
        <>
          <button type="button" className={settingsButtonClass} onClick={() => open({ group: true })}>
            New group
          </button>
          <button type="button" className={settingsPrimaryButtonClass} onClick={() => open({})}>
            New label
          </button>
        </>
      }
    >
      <div className="-mt-2">
        <div className="flex h-11 items-center gap-2 border-b border-white/[0.07] px-1">
          <Search className="h-3.5 w-3.5 text-muted-foreground" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter by name..." aria-label="Filter labels" className="h-full flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground/70" />
          <span className="flex items-center gap-1 text-muted-foreground">
            <span className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/[0.06]">
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/[0.06]">
              <LayoutList className="h-3.5 w-3.5" />
            </span>
          </span>
        </div>
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_80px] items-center gap-4 border-b border-white/[0.07] px-1 py-2 text-[12px] text-muted-foreground">
          <span className="flex items-center gap-1">
            Name <ArrowDown className="h-3 w-3" />
          </span>
          <span>Description</span>
          <span className="text-right">Issues</span>
        </div>
        {rows.map(({ label, depth }) => (
          <button
            key={label.id}
            type="button"
            onClick={() => open({ id: label.id, name: label.name, description: label.description, color: label.color, parentId: label.parentId ?? "", group: false })}
            className="grid h-11 w-full grid-cols-[minmax(0,2fr)_minmax(0,3fr)_80px] items-center gap-4 border-b border-white/[0.05] px-1 text-left text-[13px] transition-colors hover:bg-white/[0.035]"
          >
            <span className="flex min-w-0 items-center gap-2" style={{ paddingLeft: depth * 20 }}>
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: label.color }} />
              <span className="truncate text-foreground">{label.name}</span>
            </span>
            <span className="truncate text-muted-foreground">{label.description}</span>
            <span className="text-right tabular-nums text-muted-foreground">{label.usageCount}</span>
          </button>
        ))}
        {rows.length === 0 ? (
          <div className="py-16 text-center text-[13px] text-muted-foreground">{active.length === 0 ? "This team doesn't have any issue labels yet" : "No labels match your filter"}</div>
        ) : null}
        <p className="mt-6 text-center text-[12px] text-muted-foreground">
          {inheritedCount} {inheritedCount === 1 ? "label" : "labels"} inherited from workspace
        </p>
      </div>

      <Dialog open={draft !== null} onOpenChange={(next) => !next && setDraft(null)}>
        <DialogContent>
          {draft ? (
            <form
              className="flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  if (draft.id) await updateLabelAction({ id: draft.id, name: draft.name, description: draft.description, color: draft.color, parentId: draft.parentId || null });
                  else await createTeamLabelAction({ teamId: team.id, name: draft.name, description: draft.description, color: draft.color, parentId: draft.parentId || null });
                }, draft.id ? "Label updated" : draft.group ? "Group created" : "Label created");
              }}
            >
              <DialogHeader>
                <DialogTitle>{draft.id ? "Edit label" : draft.group ? "New label group" : "New label"}</DialogTitle>
              </DialogHeader>
              <input className={settingsInputClass} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Name" aria-label="Label name" required autoFocus />
              <input className={settingsInputClass} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Description" aria-label="Description" />
              <div className="flex items-center gap-1.5">
                {COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Color ${color}`}
                    onClick={() => setDraft({ ...draft, color })}
                    className="h-5 w-5 rounded-full ring-offset-2 ring-offset-surface-raised"
                    style={{ background: color, boxShadow: draft.color === color ? "0 0 0 2px hsl(var(--surface-raised)), 0 0 0 3.5px #fff" : undefined }}
                  />
                ))}
                <input className={`${settingsInputClass} ml-2 w-24`} value={draft.color} onChange={(event) => setDraft({ ...draft, color: event.target.value })} aria-label="Color" />
              </div>
              {!draft.group ? (
                <select className={`${settingsInputClass} [&>option]:bg-surface-raised`} value={draft.parentId} onChange={(event) => setDraft({ ...draft, parentId: event.target.value })} aria-label="Group">
                  <option value="">No group</option>
                  {(draft.id ? active.filter((label) => label.id !== draft.id) : groups.length ? groups : active).map((label) => (
                    <option key={label.id} value={label.id}>
                      {label.name}
                    </option>
                  ))}
                </select>
              ) : null}
              <DialogFooter>
                {draft.id ? (
                  <>
                    <button type="button" className={settingsButtonClass} disabled={pending} onClick={() => void run(() => archiveLabelAction(draft.id as string), "Label archived")}>
                      Archive
                    </button>
                    <button type="button" className={settingsDangerButtonClass} disabled={pending} onClick={() => void run(() => deleteLabelAction(draft.id as string), "Label deleted")}>
                      Delete
                    </button>
                  </>
                ) : null}
                <button type="submit" className={settingsPrimaryButtonClass} disabled={pending || !draft.name.trim()}>
                  {draft.id ? "Save" : "Create"}
                </button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </TeamSubpage>
  );
}
