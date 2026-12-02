"use client";

import { Triangle } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { cn } from "@cline/ui";
import { dayOf, enumerateDays, isWeekend, shortDay, weekdayOf, type CycleStatus, type DayPoint } from "./cycle-utils";

export const SCOPE_COLOR = "hsl(var(--ink-muted))";
export const STARTED_COLOR = "#f2c94c";
export const COMPLETED_COLOR = "#5e6ad2";
const IDEAL_COLOR = "#7c84f0";

type Live = { scope: number; started: number; completed: number };
type Series = { day: string; scope: number | null; started: number | null; completed: number | null };

function buildSeries(points: DayPoint[], start: string | null, end: string | null, today: string, status: CycleStatus, live: Live): Series[] {
  const first = start ?? dayOf(points[0]?.day) ?? today;
  const last = end ?? dayOf(points[points.length - 1]?.day) ?? today;
  const days = enumerateDays(first, last < first ? first : last);
  const byDay = new Map(points.map((point) => [dayOf(point.day) ?? point.day, point]));
  const firstScope = points.find((point) => point.scope > 0)?.scope ?? live.scope;
  let carry: DayPoint | null = null;
  return days.map((day) => {
    const row = byDay.get(day);
    if (row) carry = row;
    if (status === "upcoming") return { day, scope: live.scope, started: null, completed: null };
    if (day > today && status !== "completed") return { day, scope: null, started: null, completed: null };
    const source = carry;
    let scope = source?.scope ?? 0;
    if (scope === 0) scope = firstScope;
    let started = source?.started ?? 0;
    let completed = source?.completed ?? 0;
    if (status === "active" && day === today) {
      scope = live.scope;
      started = live.started;
      completed = live.completed;
    }
    return { day, scope, started: Math.max(started, completed), completed };
  });
}

/** Scope change since the first recorded day, in percent (Linear shows this beside the Scope legend). */
export function scopeDelta(points: DayPoint[], liveScope: number): number | null {
  const first = points.find((point) => point.scope > 0)?.scope;
  if (!first || first === liveScope) return first ? 0 : null;
  return Math.round(((liveScope - first) / first) * 100);
}

/**
 * Linear-style cycle graph: scope line, started and completed curves with soft fills, a dashed ideal-pace guide that
 * flattens over weekends, hatched weekend bands, a today marker, and a hover tooltip. Built only from
 * `cycle_daily_stats` snapshots plus the live counts for today.
 */
export function BurnupChart({
  points,
  start,
  end,
  today,
  status,
  live,
  width = 288,
  height = 172,
}: {
  points: DayPoint[];
  start: string | null;
  end: string | null;
  today: string;
  status: CycleStatus;
  live: Live;
  width?: number;
  height?: number;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const W = width;
  const H = height;
  const PAD = { l: 2, r: 6, t: 10, b: 22 };
  const series = useMemo(() => buildSeries(points, dayOf(start), dayOf(end), today, status, live), [points, start, end, today, status, live]);
  const [hover, setHover] = useState<number | null>(null);
  const n = series.length;
  const maxValue = Math.max(1, live.scope, ...series.map((row) => Math.max(row.scope ?? 0, row.started ?? 0, row.completed ?? 0)));
  const yMax = maxValue * 1.08;
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const x = (index: number) => PAD.l + (n <= 1 ? plotW / 2 : (index / (n - 1)) * plotW);
  const y = (value: number) => PAD.t + plotH - (value / yMax) * plotH;

  function line(key: "scope" | "started" | "completed"): string {
    let path = "";
    let pen = false;
    series.forEach((row, index) => {
      const value = row[key];
      if (value == null) {
        pen = false;
        return;
      }
      path += `${pen ? "L" : "M"}${x(index).toFixed(1)} ${y(value).toFixed(1)} `;
      pen = true;
    });
    return path.trim();
  }

  function area(key: "scope" | "started" | "completed"): string {
    const idx = series.map((row, index) => (row[key] == null ? -1 : index)).filter((index) => index >= 0);
    if (idx.length < 2) return "";
    const top = idx.map((index, i) => `${i === 0 ? "M" : "L"}${x(index).toFixed(1)} ${y(series[index]![key] ?? 0).toFixed(1)}`).join(" ");
    return `${top} L${x(idx[idx.length - 1]!).toFixed(1)} ${y(0).toFixed(1)} L${x(idx[0]!).toFixed(1)} ${y(0).toFixed(1)} Z`;
  }

  // Ideal pace: rises from 0 to the current scope over working days only, so it stays flat across weekends.
  const ideal = (() => {
    if (n < 2 || live.scope <= 0) return "";
    const workdays = series.map((row) => (isWeekend(row.day) ? 0 : 1));
    const total = Math.max(1, workdays.slice(1).reduce<number>((sum, value) => sum + value, 0));
    let done = 0;
    return series
      .map((row, index) => {
        if (index > 0) done += workdays[index] ?? 0;
        return `${index === 0 ? "M" : "L"}${x(index).toFixed(1)} ${y((done / total) * live.scope).toFixed(1)}`;
      })
      .join(" ");
  })();

  // Contiguous weekend bands, drawn as diagonal hatches like Linear.
  const weekends: [number, number][] = [];
  if (n > 2) {
    let open = -1;
    series.forEach((row, index) => {
      if (isWeekend(row.day)) {
        if (open < 0) open = index;
      } else if (open >= 0) {
        weekends.push([open, index]);
        open = -1;
      }
    });
    if (open >= 0) weekends.push([open, n - 1]);
  }

  const minGap = 44;
  const labelIndexes: number[] = [];
  if (n > 0) {
    labelIndexes.push(0);
    if (n > 2 && W >= 360) {
      series.forEach((row, index) => {
        if (index === 0 || index === n - 1 || weekdayOf(row.day) !== 1) return;
        const prev = labelIndexes[labelIndexes.length - 1] ?? 0;
        if (x(index) - x(prev) >= minGap && x(n - 1) - x(index) >= minGap) labelIndexes.push(index);
      });
    }
    if (n > 1) labelIndexes.push(n - 1);
  }
  const todayIndex = series.findIndex((row) => row.day === today);
  const lastStarted = [...series].reverse().findIndex((row) => row.started != null);
  const lastIndex = lastStarted < 0 ? -1 : n - 1 - lastStarted;
  const active = hover != null ? series[hover] : null;

  function onMove(event: React.MouseEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const vx = ((event.clientX - rect.left) / rect.width) * W;
    const raw = n <= 1 ? 0 : Math.round(((vx - PAD.l) / plotW) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, raw)));
  }

  const tipLeft = hover != null ? Math.min(Math.max((x(hover) / W) * 100, 14), 86) : 0;
  const base = y(0);

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full select-none" role="img" aria-label="Cycle scope, started and completed chart" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <defs>
          <pattern id={`hatch-${uid}`} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(255,255,255,0.07)" strokeWidth="2.4" />
          </pattern>
          <linearGradient id={`scope-${uid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.035" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id={`started-${uid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={STARTED_COLOR} stopOpacity="0.16" />
            <stop offset="100%" stopColor={STARTED_COLOR} stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={`completed-${uid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={COMPLETED_COLOR} stopOpacity="0.3" />
            <stop offset="100%" stopColor={COMPLETED_COLOR} stopOpacity="0.04" />
          </linearGradient>
        </defs>
        {weekends.map(([from, to]) => (
          <rect key={`${from}-${to}`} x={x(from)} y={PAD.t} width={Math.max(2, x(to) - x(from))} height={plotH} fill={`url(#hatch-${uid})`} />
        ))}
        {area("scope") ? <path d={area("scope")} fill={`url(#scope-${uid})`} /> : null}
        <line x1={PAD.l} x2={W - PAD.r} y1={base + 0.5} y2={base + 0.5} stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
        {labelIndexes.map((index) => (
          <line key={`t-${index}`} x1={x(index)} x2={x(index)} y1={base} y2={base + 4} stroke="rgba(255,255,255,0.25)" strokeWidth="1" />
        ))}
        {labelIndexes.map((index, i) => (
          <text
            key={`l-${index}`}
            x={x(index)}
            y={H - 4}
            textAnchor={i === 0 && n > 1 ? "start" : i === labelIndexes.length - 1 && n > 1 ? "end" : "middle"}
            fontSize="10.5"
            fill="hsl(var(--ink-muted))"
          >
            {shortDay(series[index]?.day)}
          </text>
        ))}
        {status === "active" && todayIndex > 0 && todayIndex < n - 1 ? <line x1={x(todayIndex)} x2={x(todayIndex)} y1={PAD.t} y2={base} stroke="rgba(255,255,255,0.16)" strokeWidth="1" /> : null}
        {area("started") ? <path d={area("started")} fill={`url(#started-${uid})`} /> : null}
        {area("completed") ? <path d={area("completed")} fill={`url(#completed-${uid})`} /> : null}
        {ideal ? <path d={ideal} fill="none" stroke={IDEAL_COLOR} strokeOpacity="0.85" strokeWidth="1.25" strokeDasharray="3 3" /> : null}
        <path d={line("scope")} fill="none" stroke={SCOPE_COLOR} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" opacity={status === "upcoming" ? 0.6 : 0.9} />
        <path d={line("started")} fill="none" stroke={STARTED_COLOR} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
        <path d={line("completed")} fill="none" stroke={COMPLETED_COLOR} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
        {lastIndex >= 0 ? (
          <g>
            <circle cx={x(lastIndex)} cy={y(series[lastIndex]?.started ?? 0)} r="3" fill={STARTED_COLOR} />
            <circle cx={x(lastIndex)} cy={y(series[lastIndex]?.completed ?? 0)} r="3" fill={COMPLETED_COLOR} />
          </g>
        ) : null}
        {hover != null ? <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={base} stroke="rgba(255,255,255,0.28)" strokeWidth="1" /> : null}
      </svg>
      {active ? (
        <div className="pointer-events-none absolute top-0 z-10 w-[140px] -translate-x-1/2 rounded-md border border-white/[0.08] bg-surface-overlay px-2.5 py-2 text-[11px] shadow-xl" style={{ left: `${tipLeft}%` }}>
          <div className="mb-1 font-medium text-foreground">{shortDay(active.day)}</div>
          {(
            [
              ["Scope", active.scope, SCOPE_COLOR],
              ["Started", active.started, STARTED_COLOR],
              ["Completed", active.completed, COMPLETED_COLOR],
            ] as const
          ).map(([label, value, color]) => (
            <div key={label} className="flex items-center gap-1.5 py-px text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-[2px]" style={{ background: color }} />
              <span className="flex-1">{label}</span>
              <span className="tabular-nums text-foreground">{value ?? "–"}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Scope / Started / Completed legend with totals, matching Linear's cycle graph. */
export function ChartLegend({
  scope,
  started,
  completed,
  delta,
  layout = "column",
  className,
}: {
  scope: number;
  started: number;
  completed: number;
  delta?: number | null;
  layout?: "column" | "row";
  className?: string;
}) {
  const pctOf = (value: number) => (scope > 0 ? Math.round((value / scope) * 100) : 0);
  const rows = [
    { label: "Scope", color: SCOPE_COLOR, value: scope, extra: delta != null && delta !== 0 ? <span className={delta < 0 ? "text-[#4cb782]" : "text-[#eb5757]"}>{delta > 0 ? `+${delta}` : delta}%</span> : null },
    { label: "Started", color: STARTED_COLOR, value: started, extra: <span className="text-muted-foreground">• {pctOf(started)}%</span> },
    { label: "Completed", color: COMPLETED_COLOR, value: completed, extra: <span className="text-muted-foreground">• {pctOf(completed)}%</span> },
  ];
  if (layout === "row") {
    return (
      <div className={cn("grid grid-cols-3 gap-3", className)}>
        {rows.map((row) => (
          <div key={row.label} className="min-w-0">
            <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <span className="h-[7px] w-[7px] shrink-0 rounded-[2px]" style={{ background: row.color }} />
              {row.label}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 pl-[15px] text-[13px] tabular-nums text-foreground">
              <Triangle className="h-3 w-3 shrink-0 text-muted-foreground" />
              {row.value}
              <span className="text-[12px]">{row.extra}</span>
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <ul className={cn("flex flex-col", className)}>
      {rows.map((row, index) => (
        <li key={row.label} className={cn("flex h-11 items-center gap-2.5 text-[13px]", index > 0 && "border-t border-white/[0.06]")}>
          <span className="h-[7px] w-[7px] shrink-0 rounded-[2px]" style={{ background: row.color }} />
          <span className="text-muted-foreground">{row.label}</span>
          <span className="flex-1" />
          <Triangle className="h-3 w-3 shrink-0 text-muted-foreground" />
          <span className="tabular-nums text-foreground">{row.value}</span>
          <span className="w-12 text-right text-[12px] tabular-nums">{row.extra}</span>
        </li>
      ))}
    </ul>
  );
}
