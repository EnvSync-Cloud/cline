"use client";

import { saveViewAction } from "@/lib/actions";
import type { TeamItem, ViewItem } from "@cline/db";
import { Dialog, DialogContent, DialogTitle, cn, toast } from "@cline/ui";
import { ArrowDown, Layers, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Initials, ghostButtonClass } from "@/components/linear/chrome";
import { Picker, propertyPillClass } from "@/components/linear/picker";

const SCOPE_LABEL = { personal: "Personal", team: "Team", workspace: "Workspace" } as const;

export function NewViewButton({ teams, defaultTeamId }: { teams: TeamItem[]; defaultTeamId?: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<"personal" | "team" | "workspace">(defaultTeamId ? "team" : "personal");
  const [teamId, setTeamId] = useState(defaultTeamId ?? teams[0]?.id ?? "");
  const [pending, setPending] = useState(false);
  const team = teams.find((item) => item.id === teamId);
  return (
    <>
      <button type="button" className={ghostButtonClass} onClick={() => setOpen(true)}>
        <Plus />
        New view
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[16%] w-[min(40rem,calc(100vw-2rem))] p-0">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!name.trim()) return;
              setPending(true);
              void saveViewAction({ name, scope, teamId: scope === "team" ? teamId || null : null, layout: "list", filters: { all: [] } })
                .then((view) => router.push(`/views/${view.id}`))
                .catch((error: unknown) => toast("Could not save", error instanceof Error ? error.message : undefined))
                .finally(() => setPending(false));
            }}
          >
            <DialogTitle className="px-4 pt-3 text-[12px] font-normal text-muted-foreground">New view</DialogTitle>
            <input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="View name" className="w-full bg-transparent px-4 pt-3 text-[18px] font-semibold outline-none placeholder:text-muted-foreground/60" required />
            <div className="flex flex-wrap gap-1.5 px-4 py-4">
              <Picker
                trigger={
                  <button type="button" className={propertyPillClass}>
                    <Layers className="h-3.5 w-3.5 text-muted-foreground" />
                    {SCOPE_LABEL[scope]}
                  </button>
                }
                placeholder="Visibility..."
                selected={[scope]}
                groups={[{ options: (Object.keys(SCOPE_LABEL) as (keyof typeof SCOPE_LABEL)[]).map((item) => ({ id: item, label: SCOPE_LABEL[item] })) }]}
                onSelect={(id) => setScope(id as typeof scope)}
              />
              {scope === "team" ? (
                <Picker
                  trigger={
                    <button type="button" className={propertyPillClass}>
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: team?.color ?? "hsl(var(--ink-muted))" }} />
                      {team?.name ?? "Team"}
                    </button>
                  }
                  placeholder="Change team..."
                  selected={[teamId]}
                  groups={[{ options: teams.map((item) => ({ id: item.id, label: item.name, icon: <span className="h-2.5 w-2.5 rounded-sm" style={{ background: item.color }} /> })) }]}
                  onSelect={setTeamId}
                />
              ) : null}
            </div>
            <div className="flex justify-end gap-2 border-t border-border/70 px-4 py-3">
              <button type="button" className={ghostButtonClass} onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="submit" disabled={pending || !name.trim()} className="inline-flex h-7 items-center rounded-md bg-primary px-3 text-[12px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
                Create view
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

const GRID = "grid grid-cols-[minmax(260px,1fr)_220px] items-center gap-4";

export function ViewsTable({ views, owners }: { views: ViewItem[]; owners: Record<string, { name: string; avatarUrl: string | null }> }) {
  const sorted = [...views].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="text-[13px]">
      <div className={cn(GRID, "h-8 border-b border-border/70 px-4 text-[12px] text-muted-foreground")}>
        <span className="flex items-center gap-1 pl-6">
          Name
          <ArrowDown className="h-3 w-3" />
        </span>
        <span>Owner</span>
      </div>
      {sorted.length === 0 ? <p className="px-10 py-10 text-muted-foreground">No views</p> : null}
      {sorted.map((view) => {
        const owner = view.ownerId ? owners[view.ownerId] : undefined;
        return (
          <Link key={view.id} href={view.layout === "board" ? `/?view=${view.id}` : `/views/${view.id}`} className={cn(GRID, "h-9 border-b border-border/40 px-4 hover:bg-accent/50")}>
            <span className="flex min-w-0 items-center gap-2.5 pl-1">
              <Layers className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate font-medium">{view.name}</span>
            </span>
            <span className="flex min-w-0 items-center gap-2 text-foreground/90">
              {owner ? (
                <>
                  <Initials name={owner.name} url={owner.avatarUrl} size={18} />
                  <span className="truncate">{owner.name}</span>
                </>
              ) : (
                <span className="text-muted-foreground">{SCOPE_LABEL[view.scope]}</span>
              )}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
