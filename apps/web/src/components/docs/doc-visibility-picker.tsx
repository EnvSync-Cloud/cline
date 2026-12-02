"use client";

import { ProjectGlyph } from "@/components/linear/glyphs";
import { Popover, PopoverContent, PopoverTrigger, cn, toast } from "@cline/ui";
import { Check, Users } from "lucide-react";
import { useState, type ReactNode } from "react";

export type ScopeTeam = { id: string; name: string; key: string; color: string };

export function DocVisibilityPicker({
  teamId,
  teamName,
  teamColor,
  teamKey,
  projectName,
  projectColor,
  projectIcon,
  teams,
  disabled,
  onSelect,
}: {
  teamId: string | null;
  teamName: string | null;
  teamColor: string | null;
  teamKey: string | null;
  projectName: string | null;
  projectColor: string | null;
  projectIcon: string | null;
  teams: ScopeTeam[];
  disabled?: boolean;
  onSelect: (team: ScopeTeam | null) => Promise<void> | void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function pick(team: ScopeTeam | null) {
    if ((team?.id ?? null) === teamId && !projectName) {
      setOpen(false);
      return;
    }
    setPending(true);
    try {
      await onSelect(team);
      setOpen(false);
    } catch (error: unknown) {
      toast("Could not update visibility", error instanceof Error ? error.message : undefined);
    } finally {
      setPending(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-visibility-trigger
          disabled={disabled || pending}
          onClick={(event) => event.stopPropagation()}
          className="flex min-w-0 max-w-full items-center gap-2 rounded-md px-1 py-0.5 text-left text-muted-foreground hover:bg-accent/70 hover:text-foreground disabled:opacity-60"
        >
          <VisibilityLabel
            teamId={teamId}
            teamName={teamName}
            teamColor={teamColor}
            teamKey={teamKey}
            projectName={projectName}
            projectColor={projectColor}
            projectIcon={projectIcon}
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="bottom"
        sideOffset={4}
        collisionPadding={12}
        onClick={(event) => event.stopPropagation()}
        data-visibility-menu
        className="z-50 w-56 overflow-hidden rounded-lg border border-white/[0.1] bg-surface-overlay p-1 text-popover-foreground shadow-2xl"
      >
        <ScopeOption selected={!teamId} pending={pending} onPick={() => void pick(null)}>
          <Users className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="truncate">Workspace</span>
        </ScopeOption>
        {teams.map((team) => (
          <ScopeOption key={team.id} selected={teamId === team.id} pending={pending} onPick={() => void pick(team)}>
            <TeamMark team={team} />
            <span className="truncate">{team.name}</span>
          </ScopeOption>
        ))}
      </PopoverContent>
    </Popover>
  );
}

function VisibilityLabel({
  teamId,
  teamName,
  teamColor,
  teamKey,
  projectName,
  projectColor,
  projectIcon,
}: {
  teamId: string | null;
  teamName: string | null;
  teamColor: string | null;
  teamKey: string | null;
  projectName: string | null;
  projectColor: string | null;
  projectIcon: string | null;
}) {
  if (projectName) {
    return (
      <>
        <ProjectGlyph icon={projectIcon} color={projectColor} size={13} />
        <span className="truncate text-foreground/90">{projectName}</span>
      </>
    );
  }
  if (teamId && teamName) {
    return (
      <>
        <TeamMark team={{ key: teamKey || teamName, color: teamColor ?? "hsl(var(--ink-muted))" }} />
        <span className="truncate text-foreground/90">{teamName}</span>
      </>
    );
  }
  return (
    <>
      <Users className="h-3.5 w-3.5" />
      <span className="truncate">Workspace</span>
    </>
  );
}

function TeamMark({ team }: { team: { key: string; color: string } }) {
  return (
    <span
      aria-hidden
      className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] text-[8px] font-semibold text-white"
      style={{ backgroundColor: team.color || "#5e6ad2" }}
    >
      {team.key.slice(0, 1)}
    </span>
  );
}

function ScopeOption({
  selected,
  pending,
  onPick,
  children,
}: {
  selected: boolean;
  pending: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={pending}
      onClick={onPick}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-foreground/90 outline-none hover:bg-white/[0.07] disabled:opacity-60",
        selected && "bg-white/[0.04]",
      )}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      {selected ? <Check className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : <span className="h-3.5 w-3.5 shrink-0" />}
    </button>
  );
}
