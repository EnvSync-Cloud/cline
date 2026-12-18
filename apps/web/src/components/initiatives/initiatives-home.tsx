"use client";

import { createInitiativeAction } from "@/lib/actions";
import { Crumb, IconButton, Initials, PillTab, SubHeader, TopBar, formatLinearDate } from "@/components/linear/chrome";
import { HEALTH_LABEL, HealthGlyph, StatusRing } from "@/components/linear/glyphs";
import { HEALTH_VALUES, INITIATIVE_STATUSES, type HealthValue, type InitiativeStatus } from "@cline/config/constants";
import type { InitiativeRecord } from "@cline/db";
import { Button, Dialog, DialogContent, DialogHeader, DialogTitle, toast } from "@cline/ui";
import { CalendarDays, Orbit, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

type Person = { id: string; name: string | null; email: string; avatarUrl: string | null };

const STATUS_LABEL: Record<InitiativeStatus, string> = {
  proposed: "Proposed",
  planned: "Planned",
  active: "Active",
  completed: "Completed",
  canceled: "Canceled",
};

const TABS = [
  { id: "active", label: "Active", statuses: ["active", "planned"] },
  { id: "proposed", label: "Proposed", statuses: ["proposed"] },
  { id: "completed", label: "Completed", statuses: ["completed", "canceled"] },
] as const;

const field = "h-8 rounded-md border border-border bg-card px-2 text-[13px]";

function tabOf(value: string | null) {
  return TABS.find((tab) => tab.id === value)?.id ?? "active";
}

export function InitiativesHome({ initiatives, members, openCreate }: { initiatives: InitiativeRecord[]; members: Person[]; openCreate?: boolean }) {
  const params = useSearchParams();
  const tab = tabOf(params.get("tab"));
  const [ownerId, setOwnerId] = useState("");
  const [health, setHealth] = useState("");
  const [creating, setCreating] = useState(Boolean(openCreate));
  const statuses = (TABS.find((item) => item.id === tab)?.statuses ?? TABS[0].statuses) as readonly InitiativeStatus[];
  const rows = useMemo(
    () =>
      initiatives.filter((initiative) => {
        if (!statuses.includes(initiative.status)) return false;
        if (ownerId && initiative.ownerId !== ownerId) return false;
        if (health && initiative.health !== health) return false;
        return true;
      }),
    [initiatives, statuses, ownerId, health],
  );
  const groups = statuses
    .map((status) => ({ status: status as InitiativeStatus, items: rows.filter((row) => row.status === status) }))
    .filter((group) => group.items.length > 0);

  return (
    <section className="flex min-h-full flex-col text-[13px]">
      <TopBar
        actions={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="h-3.5 w-3.5" />
            Create
          </Button>
        }
      >
        <Crumb current>Initiatives</Crumb>
      </TopBar>
      <SubHeader
        actions={
          <>
            <label className="sr-only" htmlFor="initiative-owner">
              Owner
            </label>
            <select id="initiative-owner" value={ownerId} onChange={(event) => setOwnerId(event.target.value)} className="h-7 rounded-md border border-border bg-transparent px-2 text-[12px] text-muted-foreground">
              <option value="">All owners</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name?.trim() || member.email}
                </option>
              ))}
            </select>
            <label className="sr-only" htmlFor="initiative-health">
              Health
            </label>
            <select id="initiative-health" value={health} onChange={(event) => setHealth(event.target.value)} className="h-7 rounded-md border border-border bg-transparent px-2 text-[12px] text-muted-foreground">
              <option value="">All health</option>
              {HEALTH_VALUES.map((value) => (
                <option key={value} value={value}>
                  {HEALTH_LABEL[value]}
                </option>
              ))}
            </select>
            <IconButton label="Initiatives">
              <Orbit />
            </IconButton>
          </>
        }
      >
        {TABS.map((item) => (
          <PillTab key={item.id} href={item.id === "active" ? "/initiatives" : `/initiatives?tab=${item.id}`} active={tab === item.id}>
            {item.label}
          </PillTab>
        ))}
      </SubHeader>
      {initiatives.length === 0 ? (
        <div className="mx-auto flex max-w-md flex-col items-start gap-3 px-6 py-16">
          <Orbit className="h-5 w-5 text-muted-foreground" />
          <p className="text-[15px] font-medium">No initiatives yet</p>
          <p className="text-[13px] leading-5 text-muted-foreground">Group projects that share a goal. Health, target date, and progress show up on this list.</p>
          <Button size="sm" onClick={() => setCreating(true)}>
            Create initiative
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="px-6 py-10 text-muted-foreground">No initiatives match these filters.</p>
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-[920px]">
            <div className="grid h-7 grid-cols-[minmax(240px,1fr)_140px_160px_140px_88px_minmax(180px,240px)] items-center gap-2 border-b border-border/70 px-4 text-[12px] text-muted-foreground">
              <span>Name</span>
              <span>Health</span>
              <span>Owner</span>
              <span>Target</span>
              <span>Progress</span>
              <span>Latest update</span>
            </div>
            {groups.map((group) => (
              <div key={group.status}>
                <div className="flex h-8 items-center gap-2 border-b border-border/40 bg-card/30 px-4 text-[12px] font-medium">
                  {STATUS_LABEL[group.status]}
                  <span className="text-muted-foreground">{group.items.length}</span>
                </div>
                {group.items.map((initiative) => (
                  <InitiativeRow key={initiative.id} initiative={initiative} />
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
      <CreateInitiative open={creating} members={members} onOpenChange={setCreating} />
    </section>
  );
}

function InitiativeRow({ initiative }: { initiative: InitiativeRecord }) {
  const update = initiative.lastUpdate?.replace(/\s+/g, " ").trim();
  return (
    <Link
      href={`/initiatives/${initiative.id}`}
      className="grid h-10 grid-cols-[minmax(240px,1fr)_140px_160px_140px_88px_minmax(180px,240px)] items-center gap-2 border-b border-border/40 px-4 hover:bg-accent/50"
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="h-3.5 w-3.5 shrink-0 rounded-[3px]" style={{ background: initiative.color || "#5e6ad2" }} />
        <span className="truncate font-medium">{initiative.name}</span>
        <span className="shrink-0 text-[12px] text-muted-foreground">{initiative.projectIds.length} projects</span>
      </span>
      <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
        <HealthGlyph health={initiative.health} size={14} />
        <span className="truncate">{HEALTH_LABEL[initiative.health] ?? initiative.health}</span>
      </span>
      <span className="flex min-w-0 items-center gap-1.5">
        {initiative.ownerName ? (
          <>
            <Initials name={initiative.ownerName} size={16} />
            <span className="truncate">{initiative.ownerName}</span>
          </>
        ) : (
          <span className="text-muted-foreground">No owner</span>
        )}
      </span>
      <span className="flex items-center gap-1.5 text-muted-foreground">
        {initiative.targetDate ? (
          <>
            <CalendarDays className="h-3.5 w-3.5" />
            <span className="text-foreground/90">{formatLinearDate(initiative.targetDate, true)}</span>
          </>
        ) : null}
      </span>
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <StatusRing category={initiative.status === "completed" ? "completed" : initiative.status === "active" ? "started" : "backlog"} percent={initiative.percentComplete} />
        <span className="tabular-nums text-foreground/90">{initiative.percentComplete}%</span>
      </span>
      <span className="truncate text-[12px] text-muted-foreground">{update || "No updates"}</span>
    </Link>
  );
}

function CreateInitiative({ open, members, onOpenChange }: { open: boolean; members: Person[]; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [status, setStatus] = useState<InitiativeStatus>("proposed");
  const [health, setHealth] = useState<HealthValue>("none");
  const [pending, setPending] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New initiative</DialogTitle>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            setPending(true);
            void createInitiativeAction({
              name,
              ownerId: ownerId || null,
              targetDate: targetDate || null,
              status,
              health,
            })
              .then((created) => {
                onOpenChange(false);
                setName("");
                router.push(`/initiatives/${created.id}`);
              })
              .catch((error: unknown) => toast("Could not create", error instanceof Error ? error.message : "Could not create."))
              .finally(() => setPending(false));
          }}
        >
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Initiative name" required className={field} aria-label="Name" />
          <div className="grid grid-cols-2 gap-2">
            <select value={ownerId} onChange={(event) => setOwnerId(event.target.value)} className={field} aria-label="Owner">
              <option value="">No owner</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name?.trim() || member.email}
                </option>
              ))}
            </select>
            <input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} className={field} aria-label="Target date" />
            <select value={status} onChange={(event) => setStatus(event.target.value as InitiativeStatus)} className={field} aria-label="Status">
              {INITIATIVE_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {STATUS_LABEL[value]}
                </option>
              ))}
            </select>
            <select value={health} onChange={(event) => setHealth(event.target.value as HealthValue)} className={field} aria-label="Health">
              {HEALTH_VALUES.map((value) => (
                <option key={value} value={value}>
                  {HEALTH_LABEL[value]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={pending}>
              Create
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
