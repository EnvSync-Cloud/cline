"use client";

import { cn } from "@cline/ui";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { CycleSummary } from "./cycle-data";
import { CycleIcon, CycleStatusPill, ProgressRing, TeamSquare } from "./cycle-ui";
import { cycleTitle, dateRange, type CycleStatus } from "./cycle-utils";

const TABS: { value: CycleStatus; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "upcoming", label: "Upcoming" },
  { value: "completed", label: "Completed" },
];

function Sparkline({ values, total, tone }: { values: (number | null)[]; total: number; tone: string }) {
  const W = 84;
  const H = 22;
  const max = Math.max(1, total);
  const n = values.length;
  const x = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * W);
  const y = (v: number) => H - 2 - (v / max) * (H - 4);
  const known = values.map((v, i) => (v == null ? null : ([i, v] as const))).filter((pair): pair is readonly [number, number] => pair != null);
  const path = known.map(([i, v], index) => `${index === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const areaPath = known.length > 1 ? `${path} L${x(known[known.length - 1]![0]).toFixed(1)} ${H} L${x(known[0]![0]).toFixed(1)} ${H} Z` : "";
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden className="shrink-0">
      <line x1="0" x2={W} y1={y(max)} y2={y(max)} stroke="rgba(255,255,255,0.14)" strokeDasharray="2 3" />
      <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} stroke="rgba(255,255,255,0.06)" />
      {areaPath ? <path d={areaPath} fill={tone} opacity="0.16" /> : null}
      {path ? <path d={path} fill="none" stroke={tone} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" /> : null}
    </svg>
  );
}

export function CycleList({
  title,
  team,
  items,
  headerExtra,
  children,
}: {
  title: string;
  team: { name: string; color: string; key: string } | null;
  items: CycleSummary[];
  headerExtra?: ReactNode;
  children?: ReactNode;
}) {
  const counts = { active: 0, upcoming: 0, completed: 0 };
  for (const item of items) counts[item.status] += 1;
  const initial = counts.active > 0 ? "active" : counts.upcoming > 0 ? "upcoming" : counts.completed > 0 ? "completed" : "active";
  const [tab, setTab] = useState<CycleStatus>(initial);
  const shown = items
    .filter((item) => item.status === tab)
    .sort((a, b) => (tab === "completed" ? (b.cycle.number ?? 0) - (a.cycle.number ?? 0) : (a.cycle.number ?? 0) - (b.cycle.number ?? 0)));
  const showTeam = !team;

  return (
    <section className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-1.5 border-b border-white/[0.06] px-4 text-[13px]">
        {team ? (
          <>
            <Link href={`/teams/${team.key}`} className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-muted-foreground hover:bg-white/[0.05] hover:text-foreground">
              <TeamSquare name={team.name} color={team.color} />
              {team.name}
            </Link>
            <ChevronRight className="h-3 w-3 text-muted-foreground/60" />
          </>
        ) : null}
        <span className="flex items-center gap-1.5 px-1.5 py-1 font-medium text-foreground">
          <CycleIcon className="text-foreground/80" />
          {title}
        </span>
        <div className="ml-auto flex items-center gap-2">{headerExtra}</div>
      </header>
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-white/[0.06] px-4">
        {TABS.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setTab(item.value)}
            className={cn("flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[13px] transition-colors", tab === item.value ? "bg-white/[0.08] text-foreground" : "text-muted-foreground hover:bg-white/[0.04] hover:text-foreground")}
          >
            {item.label}
            <span className="text-[12px] tabular-nums text-muted-foreground">{counts[item.value]}</span>
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {children}
        {shown.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1 py-24 text-center">
            <CycleIcon className="mb-2 h-5 w-5 text-muted-foreground/50" />
            <p className="text-[13px] text-foreground">No {tab} cycles</p>
            <p className="text-[12px] text-muted-foreground">{tab === "upcoming" ? "Turn cycles on for a team to generate the upcoming set." : "Cycles show up here as they move through their lifecycle."}</p>
          </div>
        ) : (
          shown.map((item) => (
            <Link
              key={item.cycle.id}
              href={`/cycles/${item.cycle.id}`}
              className="flex h-12 items-center gap-3 border-b border-white/[0.04] px-6 text-[13px] transition-colors hover:bg-white/[0.03]"
            >
              <ProgressRing value={item.percent} size={16} tone={item.status === "active" ? "#f2c94c" : "#5e6ad2"} />
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate font-medium text-foreground">{cycleTitle(item.cycle)}</span>
                {item.status === "active" ? <CycleStatusPill status="active" /> : null}
              </span>
              {showTeam && item.teamName ? (
                <span className="flex shrink-0 items-center gap-1.5 text-[12px] text-muted-foreground">
                  <TeamSquare name={item.teamName} color={item.teamColor ?? "#5e6ad2"} className="h-3.5 w-3.5 text-[8px]" />
                  {item.teamName}
                </span>
              ) : null}
              <span className="flex-1" />
              <span className="w-[120px] shrink-0 text-right text-[12px] text-muted-foreground">{dateRange(item.cycle.startsAt, item.cycle.endsAt)}</span>
              <Sparkline values={item.spark} total={item.total} tone={item.status === "completed" ? "#5e6ad2" : "#f2c94c"} />
              <span className="w-9 shrink-0 text-right text-[12px] tabular-nums text-foreground">{item.percent}%</span>
              <span className="w-[68px] shrink-0 text-right text-[12px] tabular-nums text-muted-foreground">
                {item.total} {item.total === 1 ? "issue" : "issues"}
              </span>
            </Link>
          ))
        )}
      </div>
    </section>
  );
}
