"use client";

import { ensureCyclesAction, updateTeamCycleSettingsAction } from "@/lib/actions";
import type { TeamCycleSettingsRecord } from "@cline/db";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  cn,
  toast,
} from "@cline/ui";
import { ArrowUpRight, ChevronDown, ChevronRight, MoreHorizontal, RefreshCw, Settings2, Triangle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { BurnupChart, ChartLegend, COMPLETED_COLOR, scopeDelta, STARTED_COLOR } from "./cycle-burnup";
import { capacityOf, computeVelocity, type CycleSummary, type CycleVelocity } from "./cycle-data";
import { CycleSettingsForm } from "./cycle-settings";
import { TeamSquare } from "./cycle-ui";
import { cycleTitle, dateRange, dayNumber, dayOf, shortDay, weekdaysBetween, type CycleStatus, type DayPoint } from "./cycle-utils";

const TABS: { value: CycleStatus; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "upcoming", label: "Upcoming" },
  { value: "completed", label: "Completed" },
];
const MENU = "border-line-strong bg-surface-overlay text-[13px]";
const UNSTARTED_COLOR = "rgba(255,255,255,0.10)";

type Team = { id: string; name: string; color: string; key: string };

/** Linear's cycle glyph: a ring (filled by progress on the current cycle) around a small play mark. */
function CycleGlyph({ status, percent, size = 16 }: { status: CycleStatus; percent: number; size?: number }) {
  const stroke = 1.5;
  const r = (size - stroke) / 2 - 0.5;
  const c = 2 * Math.PI * r;
  const ring = status === "completed" ? 100 : status === "active" ? Math.max(6, percent) : 0;
  const tone = status === "active" ? COMPLETED_COLOR : "hsl(var(--ink-faint))";
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={stroke} strokeDasharray={status === "upcoming" ? "1.6 1.8" : undefined} />
      {ring > 0 ? (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={tone}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(Math.min(100, ring) / 100) * c} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      ) : null}
      <path d={`M${size / 2 - 1.6} ${size / 2 - 2.6} L${size / 2 + 2.6} ${size / 2} L${size / 2 - 1.6} ${size / 2 + 2.6} Z`} fill={status === "active" ? "hsl(var(--ink))" : "hsl(var(--ink-muted))"} />
    </svg>
  );
}

function MetricRing({ value, tone }: { value: number; tone: string }) {
  const size = 14;
  const r = 5.5;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="shrink-0 -rotate-90">
      <circle cx="7" cy="7" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="2" />
      {value > 0 ? <circle cx="7" cy="7" r={r} fill="none" stroke={tone} strokeWidth="2" strokeLinecap="round" strokeDasharray={`${(Math.min(100, value) / 100) * c} ${c}`} /> : null}
    </svg>
  );
}

function capacityTone(value: number) {
  return value > 110 ? "#f2994a" : value > 100 ? STARTED_COLOR : COMPLETED_COLOR;
}

function StatusChip({ status }: { status: CycleStatus }) {
  return (
    <span className={cn("inline-flex h-[22px] shrink-0 items-center rounded-[5px] px-2 text-[12px]", status === "active" ? "bg-white/[0.07] text-foreground/90" : "bg-white/[0.05] text-muted-foreground")}>
      {status === "active" ? "Current" : status === "upcoming" ? "Upcoming" : "Completed"}
    </span>
  );
}

/** Completed / started / unstarted share of scope. */
function SegmentBar({ item, className }: { item: CycleSummary; className?: string }) {
  const total = Math.max(1, item.total);
  return (
    <span className={cn("flex h-[5px] overflow-hidden rounded-full", className)} style={{ background: UNSTARTED_COLOR }} title={`${item.done} completed · ${item.started} started · ${item.unstarted} not started`}>
      {item.total > 0 ? (
        <>
          <span style={{ width: `${(item.done / total) * 100}%`, background: COMPLETED_COLOR }} />
          <span style={{ width: `${(item.started / total) * 100}%`, background: STARTED_COLOR }} />
        </>
      ) : null}
    </span>
  );
}

function useRunner() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  async function run(work: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await work();
      toast(ok);
      router.refresh();
    } catch (error) {
      toast("Something went wrong", error instanceof Error ? error.message : "Try again.");
    } finally {
      setPending(false);
    }
  }
  return { pending, run };
}

function SettingsPopover({ team, settings, adminHref }: { team: Team; settings: TeamCycleSettingsRecord; adminHref: string }) {
  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Cycle settings"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground data-[state=open]:bg-white/[0.06] data-[state=open]:text-foreground"
            >
              <Settings2 className="h-3.5 w-3.5" />
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Cycle settings</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="w-[300px] border-line-strong bg-surface-overlay p-0 text-[13px] shadow-2xl">
        <div className="flex h-10 items-center justify-between border-b border-white/[0.06] px-3">
          <span className="font-medium text-foreground">Cycle settings</span>
          <span className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <TeamSquare name={team.name} color={team.color} className="h-3.5 w-3.5 text-[8px]" />
            {team.name}
          </span>
        </div>
        <div className="px-3 py-3">
          <CycleSettingsForm key={JSON.stringify(settings)} teamId={team.id} settings={settings} />
        </div>
        <Link href={adminHref} className="flex h-9 items-center justify-between border-t border-white/[0.06] px-3 text-[12px] text-muted-foreground transition-colors hover:bg-white/[0.03] hover:text-foreground">
          Open full team cycle settings
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </PopoverContent>
    </Popover>
  );
}

function StatCell({ label, children, hint }: { label: string; children: ReactNode; hint: string }) {
  return (
    <div className="min-w-0 flex-1 px-4 py-3">
      <p className="truncate text-[12px] text-muted-foreground">{label}</p>
      <div className="mt-1 flex items-baseline gap-1.5 text-[15px] font-medium tabular-nums text-foreground">{children}</div>
      <p className="mt-0.5 truncate text-[11px] text-muted-foreground/80">{hint}</p>
    </div>
  );
}

function VelocityStrip({ items, velocity, active }: { items: CycleSummary[]; velocity: CycleVelocity; active: CycleSummary | undefined }) {
  const next = items.filter((item) => item.status === "upcoming").sort((a, b) => (a.cycle.number ?? 0) - (b.cycle.number ?? 0))[0];
  const nextCapacity = next ? capacityOf(next, velocity) : null;
  const window = velocity.sample > 0 ? `Last ${velocity.sample} completed ${velocity.sample === 1 ? "cycle" : "cycles"}` : "No completed cycles yet";
  return (
    <div className="flex divide-x divide-white/[0.06] overflow-hidden rounded-lg border border-white/[0.06] bg-surface-panel">
      <StatCell label="Completion rate" hint={window}>
        {velocity.sample > 0 ? `${velocity.completionRate}%` : "—"}
      </StatCell>
      <StatCell label="Velocity" hint="Average completed per cycle">
        {velocity.sample > 0 ? (
          <>
            {velocity.issuesPerCycle}
            <span className="text-[12px] font-normal text-muted-foreground">issues</span>
            {velocity.pointsPerCycle > 0 ? (
              <span className="ml-1 inline-flex items-center gap-1 text-[12px] font-normal text-muted-foreground">
                <Triangle className="h-2.5 w-2.5" />
                {velocity.pointsPerCycle} pts
              </span>
            ) : null}
          </>
        ) : (
          "—"
        )}
      </StatCell>
      <StatCell label="Active scope" hint={active ? `${cycleTitle(active.cycle)} · ${active.done} of ${active.total} completed` : "No cycle in progress"}>
        {active ? (
          <>
            {active.total}
            <span className="text-[12px] font-normal text-muted-foreground">issues</span>
            {active.points > 0 ? (
              <span className="ml-1 inline-flex items-center gap-1 text-[12px] font-normal text-muted-foreground">
                <Triangle className="h-2.5 w-2.5" />
                {active.points}
              </span>
            ) : null}
          </>
        ) : (
          "—"
        )}
      </StatCell>
      <StatCell label="Next cycle capacity" hint={next ? `${cycleTitle(next.cycle)} · ${next.total} planned` : "Nothing planned yet"}>
        {nextCapacity != null ? (
          <span className="inline-flex items-center gap-1.5">
            <MetricRing value={nextCapacity} tone={capacityTone(nextCapacity)} />
            {nextCapacity}%
          </span>
        ) : (
          "—"
        )}
      </StatCell>
    </div>
  );
}

function RowMetrics({ item, velocity, today }: { item: CycleSummary; velocity: CycleVelocity; today: string }) {
  const capacity = capacityOf(item, velocity);
  const end = dayOf(item.cycle.endsAt);
  const start = dayOf(item.cycle.startsAt);
  let primary: ReactNode = null;
  let secondary: ReactNode = null;
  if (item.status === "completed") {
    primary = (
      <>
        <MetricRing value={item.success} tone={COMPLETED_COLOR} />
        <span className="tabular-nums text-foreground">{item.success}%</span>
        <span className="text-muted-foreground">success</span>
      </>
    );
    secondary = (
      <>
        <Triangle className="h-3 w-3 text-muted-foreground" />
        <span className="tabular-nums text-foreground">{item.points > 0 ? item.pointsDone : item.done}</span>
        <span className="text-muted-foreground">completed</span>
      </>
    );
  } else {
    primary =
      capacity != null ? (
        <>
          <MetricRing value={capacity} tone={capacityTone(capacity)} />
          <span className="tabular-nums text-foreground">{capacity}%</span>
          <span className="text-muted-foreground">of capacity</span>
        </>
      ) : (
        <span className="text-muted-foreground/70">No velocity yet</span>
      );
    if (item.status === "active" && end) {
      const left = dayNumber(end) >= dayNumber(today) ? weekdaysBetween(today, end) : 0;
      secondary = (
        <>
          <span className="tabular-nums text-foreground">{left}</span>
          <span className="text-muted-foreground">{left === 1 ? "weekday" : "weekdays"} left</span>
        </>
      );
    } else if (start) {
      const until = Math.max(0, dayNumber(start) - dayNumber(today));
      secondary = (
        <>
          <span className="text-muted-foreground">starts in</span>
          <span className="tabular-nums text-foreground">{until}d</span>
        </>
      );
    }
  }
  return (
    <>
      <span className="hidden w-[148px] shrink-0 items-center gap-1.5 text-[13px] xl:flex">{primary}</span>
      <span className="flex w-[124px] shrink-0 items-center gap-1.5 text-[13px]">{secondary}</span>
    </>
  );
}

function CycleRow({
  item,
  velocity,
  today,
  chart,
  expanded,
  onToggle,
  last,
}: {
  item: CycleSummary;
  velocity: CycleVelocity;
  today: string;
  chart: DayPoint[] | undefined;
  expanded: boolean;
  onToggle: (() => void) | null;
  last: boolean;
}) {
  const router = useRouter();
  const href = `/cycles/${item.cycle.id}`;
  const start = dayOf(item.cycle.startsAt);
  const live = useMemo(() => ({ scope: item.total, started: item.started + item.done, completed: item.done }), [item.total, item.started, item.done]);
  const delta = chart ? scopeDelta(chart, item.total) : null;
  const month = start ? shortDay(start).split(" ")[0] : "";
  const day = start ? shortDay(start).split(" ")[1] : "";

  return (
    <div className={cn("group/cycle relative", !last && "border-b border-white/[0.06]", item.status === "active" && "bg-white/[0.012]")}>
      {/* Timeline gutter */}
      <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-[64px]">
        <span className="absolute inset-y-0 left-[44px] w-px bg-white/[0.08]" />
        <span className="absolute left-0 top-[14px] w-[34px] text-right text-[11px] leading-[13px] text-muted-foreground/80">
          {month}
          <br />
          {day}
        </span>
        <span
          className={cn("absolute left-[40.5px] top-[20px] h-2 w-2 rounded-full border", item.status === "active" ? "border-[#5e6ad2] bg-[#5e6ad2]" : item.status === "completed" ? "border-ink-faint bg-ink-faint" : "border-white/30 bg-surface-panel")}
        />
      </div>
      <div
        role="link"
        tabIndex={0}
        onClick={() => router.push(href)}
        onKeyDown={(event) => {
          if (event.key === "Enter") router.push(href);
        }}
        className="flex h-[52px] cursor-pointer items-center gap-3 pl-[72px] pr-3 text-[13px] outline-none transition-colors hover:bg-white/[0.025] focus-visible:bg-white/[0.035]"
      >
        <CycleGlyph status={item.status} percent={item.percent} />
        <span className="flex min-w-0 items-baseline gap-2.5">
          <Link href={href} onClick={(event) => event.stopPropagation()} className="truncate font-medium text-foreground hover:underline">
            {cycleTitle(item.cycle)}
          </Link>
          <span className="shrink-0 text-[12px] text-muted-foreground">{dateRange(item.cycle.startsAt, item.cycle.endsAt)}</span>
        </span>
        <span className="flex-1" />
        <StatusChip status={item.status} />
        <span className="hidden w-[132px] shrink-0 items-center gap-2 lg:flex">
          <SegmentBar item={item} className="flex-1" />
          <span className="w-9 text-right text-[12px] tabular-nums text-foreground">{item.percent}%</span>
        </span>
        <span className="w-[64px] shrink-0 text-right text-[12px] tabular-nums text-muted-foreground" title="Completed / total issues">
          <span className="text-foreground">{item.done}</span>/{item.total}
        </span>
        <span className="hidden w-[52px] shrink-0 items-center justify-end gap-1 text-[12px] tabular-nums text-muted-foreground md:flex" title="Estimate points">
          <Triangle className="h-2.5 w-2.5" />
          {item.points}
        </span>
        <span className="mx-1 h-4 w-px shrink-0 bg-white/[0.06]" />
        <RowMetrics item={item} velocity={velocity} today={today} />
        <span className="flex w-[56px] shrink-0 items-center justify-end gap-0.5" onClick={(event) => event.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`${cycleTitle(item.cycle)} actions`}
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground opacity-0 transition hover:bg-white/[0.06] hover:text-foreground focus-visible:opacity-100 group-hover/cycle:opacity-100 data-[state=open]:opacity-100"
              >
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className={cn("w-48", MENU)}>
              <DropdownMenuItem asChild>
                <Link href={href}>Open cycle</Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  void navigator.clipboard?.writeText(`${window.location.origin}${href}`);
                  toast("Link copied");
                }}
              >
                Copy link
              </DropdownMenuItem>
              {onToggle ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={onToggle}>{expanded ? "Hide progress graph" : "Show progress graph"}</DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
          {onToggle ? (
            <button
              type="button"
              aria-label={expanded ? "Collapse progress graph" : "Expand progress graph"}
              aria-expanded={expanded}
              onClick={onToggle}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
            >
              <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", !expanded && "-rotate-90")} />
            </button>
          ) : (
            <span className="w-6" />
          )}
        </span>
      </div>
      {onToggle && expanded ? (
        <div className="grid grid-cols-[minmax(0,1fr)_260px] gap-8 pb-5 pl-[72px] pr-14 pt-1">
          {item.total > 0 || (chart?.length ?? 0) > 0 ? (
            <BurnupChart points={chart ?? []} start={item.cycle.startsAt} end={item.cycle.endsAt} today={today} status={item.status} live={live} width={640} height={168} />
          ) : (
            <div className="flex h-[150px] items-center justify-center rounded-md border border-dashed border-white/[0.08] text-[12px] text-muted-foreground">Add issues to this cycle to start tracking progress.</div>
          )}
          <div className="self-center">
            <ChartLegend scope={item.total} started={item.started + item.done} completed={item.done} delta={delta} />
            <Link href={href} onClick={(event) => event.stopPropagation()} className="mt-2 inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground">
              View cycle
              <ChevronRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DisabledState({ team, settings, adminHref }: { team: Team; settings: TeamCycleSettingsRecord; adminHref: string }) {
  const { pending, run } = useRunner();
  const inherited = Boolean(settings.inheritedFrom);
  return (
    <div className="flex flex-1 items-center justify-center px-6 pb-16">
      <div className="flex max-w-[420px] flex-col items-center text-center">
        <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden className="mb-5 text-muted-foreground/70">
          <circle cx="24" cy="24" r="21" stroke="currentColor" strokeWidth="2" strokeDasharray="2 5.2" strokeLinecap="round" />
          <path d="M20 16.5v15l12-7.5-12-7.5Z" fill="currentColor" />
        </svg>
        <h2 className="text-[15px] font-medium text-foreground">Cycles</h2>
        <p className="mt-2 text-[13px] leading-5 text-muted-foreground">
          Cycles are time-boxed periods of work, like sprints. Turn them on to give {team.name} a steady cadence, automatic rollover of unfinished work, and velocity tracking.
        </p>
        {inherited ? (
          <p className="mt-4 text-[12px] text-muted-foreground">This team inherits cycles from its parent team. Enable cycles there.</p>
        ) : (
          <button
            type="button"
            disabled={pending}
            onClick={() => void run(() => updateTeamCycleSettingsAction({ teamId: team.id, enabled: true }), "Cycles enabled")}
            className="mt-5 inline-flex h-8 items-center rounded-md bg-[#5e6ad2] px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-[#6c78e0] disabled:opacity-60"
          >
            {pending ? "Enabling…" : "Enable cycles"}
          </button>
        )}
        <Link href={adminHref} className="mt-3 text-[12px] text-muted-foreground hover:text-foreground">
          Customize duration and cadence first
        </Link>
      </div>
    </div>
  );
}

export function TeamCycles({
  team,
  items,
  settings,
  charts,
  today,
}: {
  team: Team;
  items: CycleSummary[];
  settings: TeamCycleSettingsRecord;
  charts: Record<string, DayPoint[]>;
  today: string;
}) {
  const counts = { active: 0, upcoming: 0, completed: 0 };
  for (const item of items) counts[item.status] += 1;
  const initial: CycleStatus = counts.active > 0 ? "active" : counts.upcoming > 0 ? "upcoming" : counts.completed > 0 ? "completed" : "active";
  const [tab, setTab] = useState<CycleStatus>(initial);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const { pending, run } = useRunner();
  const velocity = useMemo(() => computeVelocity(items), [items]);
  const active = items.find((item) => item.status === "active");
  const inherited = Boolean(settings.inheritedFrom);
  const adminHref = `/settings/administration/teams/${team.key}/cycles`;
  const disabled = !settings.enabled && items.length === 0;
  const shown = items
    .filter((item) => item.status === tab)
    .sort((a, b) => (tab === "completed" ? (b.cycle.number ?? 0) - (a.cycle.number ?? 0) : (a.cycle.number ?? 0) - (b.cycle.number ?? 0)));

  return (
    <section className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-surface-base">
      <header className="flex h-11 shrink-0 items-center gap-1.5 border-b border-white/[0.06] px-4 text-[13px]">
        <Link href={`/teams/${team.key}`} className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-muted-foreground hover:bg-white/[0.05] hover:text-foreground">
          <TeamSquare name={team.name} color={team.color} />
          {team.name}
        </Link>
        <ChevronRight className="h-3 w-3 text-muted-foreground/60" />
        <span className="px-1.5 py-1 font-medium text-foreground">{disabled ? "Cycles" : "All cycles"}</span>
        <div className="ml-auto flex items-center gap-1">
          {settings.enabled && !inherited ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => void run(() => ensureCyclesAction(team.id), "Upcoming cycles generated")}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 text-[12px] text-foreground/90 transition-colors hover:bg-white/[0.07] disabled:opacity-60"
            >
              <RefreshCw className={cn("h-3.5 w-3.5 text-muted-foreground", pending && "animate-spin")} />
              Generate upcoming
            </button>
          ) : null}
          <SettingsPopover team={team} settings={settings} adminHref={adminHref} />
        </div>
      </header>

      {disabled ? (
        <DisabledState team={team} settings={settings} adminHref={adminHref} />
      ) : (
        <>
          <div className="flex h-10 shrink-0 items-center gap-1 border-b border-white/[0.06] px-4">
            {TABS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setTab(item.value)}
                className={cn(
                  "flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[13px] transition-colors",
                  tab === item.value ? "bg-white/[0.08] text-foreground" : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground",
                )}
              >
                {item.label}
                <span className="text-[12px] tabular-nums text-muted-foreground">{counts[item.value]}</span>
              </button>
            ))}
            {!settings.enabled ? <span className="ml-auto text-[12px] text-muted-foreground">Cycles are turned off — existing cycles stay read-only.</span> : null}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            <div className="mx-auto flex max-w-[1180px] flex-col gap-4">
              <VelocityStrip items={items} velocity={velocity} active={active} />
              <div className="overflow-hidden rounded-lg border border-white/[0.06] bg-surface-panel">
                <div className="flex h-9 items-center gap-2 border-b border-white/[0.06] pl-4 pr-3 text-[13px]">
                  <span className="font-medium text-foreground">{tab === "active" ? "Current cycle" : tab === "upcoming" ? "Upcoming cycles" : "Completed cycles"}</span>
                  <span className="text-[12px] tabular-nums text-muted-foreground">{shown.length}</span>
                  <span className="flex-1" />
                  <span className="flex items-center gap-3 text-[12px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-[7px] w-[7px] rounded-[2px]" style={{ background: COMPLETED_COLOR }} />
                      Completed
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-[7px] w-[7px] rounded-[2px]" style={{ background: STARTED_COLOR }} />
                      Started
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-[7px] w-[7px] rounded-[2px] bg-white/20" />
                      Not started
                    </span>
                  </span>
                </div>
                {shown.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-1 py-16 text-center">
                    <p className="text-[13px] text-foreground">No {tab} cycles</p>
                    <p className="text-[12px] text-muted-foreground">
                      {tab === "active" ? "The next cycle starts automatically on its start date." : tab === "upcoming" ? "Generate upcoming cycles from the header, or adjust the cadence in Cycle settings." : "Cycles land here once they end."}
                    </p>
                  </div>
                ) : (
                  shown.map((item, index) => {
                    const expandable = item.status === "active";
                    const expanded = expandable && collapsed[item.cycle.id] !== true;
                    return (
                      <CycleRow
                        key={item.cycle.id}
                        item={item}
                        velocity={velocity}
                        today={today}
                        chart={charts[item.cycle.id]}
                        expanded={expanded}
                        onToggle={expandable ? () => setCollapsed({ ...collapsed, [item.cycle.id]: expanded }) : null}
                        last={index === shown.length - 1}
                      />
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
