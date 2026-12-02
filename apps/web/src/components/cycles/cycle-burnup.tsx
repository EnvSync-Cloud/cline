"use client";

import { useMemo, useRef, useState } from "react";
import { dayOf, enumerateDays, shortDay, type CycleStatus, type DayPoint } from "./cycle-utils";

export const SCOPE_COLOR = "#8a8f98";
export const STARTED_COLOR = "#f2c94c";
export const COMPLETED_COLOR = "#5e6ad2";

const W = 288;
const H = 172;
const PAD = { l: 24, r: 8, t: 10, b: 22 };

type Live = { scope: number; started: number; completed: number };
type Series = { day: string; scope: number | null; started: number | null; completed: number | null };

function niceStep(rough: number): number {
  const base = 10 ** Math.floor(Math.log10(Math.max(rough, 1)));
  for (const mult of [1, 2, 5, 10]) if (base * mult >= rough) return Math.max(1, Math.round(base * mult * 10) / 10);
  return base * 10;
}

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

export function BurnupChart({
  points,
  start,
  end,
  today,
  status,
  live,
}: {
  points: DayPoint[];
  start: string | null;
  end: string | null;
  today: string;
  status: CycleStatus;
  live: Live;
}) {
  const series = useMemo(() => buildSeries(points, dayOf(start), dayOf(end), today, status, live), [points, start, end, today, status, live]);
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const n = series.length;
  const maxValue = Math.max(1, live.scope, ...series.map((row) => Math.max(row.scope ?? 0, row.started ?? 0, row.completed ?? 0)));
  const step = niceStep(maxValue / 4);
  const yMax = step * Math.ceil(maxValue / step);
  const ticks: number[] = [];
  for (let value = 0; value <= yMax + 0.0001; value += step) ticks.push(value);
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

  function area(key: "started" | "completed"): string {
    const idx = series.map((row, index) => (row[key] == null ? -1 : index)).filter((index) => index >= 0);
    if (idx.length < 2) return "";
    const top = idx.map((index, i) => `${i === 0 ? "M" : "L"}${x(index).toFixed(1)} ${y(series[index]![key] ?? 0).toFixed(1)}`).join(" ");
    return `${top} L${x(idx[idx.length - 1]!).toFixed(1)} ${y(0).toFixed(1)} L${x(idx[0]!).toFixed(1)} ${y(0).toFixed(1)} Z`;
  }

  const labelIndexes = n <= 1 ? [0] : n === 2 ? [0, 1] : [0, Math.floor((n - 1) / 2), n - 1];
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

  const target = { x1: x(0), y1: y(0), x2: x(n - 1), y2: y(live.scope) };
  const tipLeft = hover != null ? Math.min(Math.max((x(hover) / W) * 100, 22), 78) : 0;

  return (
    <div ref={box} className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full select-none" role="img" aria-label="Cycle burn-up chart" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="cy-started" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={STARTED_COLOR} stopOpacity="0.28" />
            <stop offset="100%" stopColor={STARTED_COLOR} stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="cy-completed" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={COMPLETED_COLOR} stopOpacity="0.42" />
            <stop offset="100%" stopColor={COMPLETED_COLOR} stopOpacity="0.04" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(tick)} y2={y(tick)} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
            <text x={PAD.l - 6} y={y(tick) + 3} textAnchor="end" fontSize="9" fill="#6b6f76">
              {tick}
            </text>
          </g>
        ))}
        {labelIndexes.map((index, i) => (
          <text key={`${index}-${i}`} x={x(index)} y={H - 6} textAnchor={i === 0 && n > 1 ? "start" : i === labelIndexes.length - 1 && n > 1 ? "end" : "middle"} fontSize="9" fill="#6b6f76">
            {shortDay(series[index]?.day)}
          </text>
        ))}
        {todayIndex > 0 && todayIndex < n - 1 ? <line x1={x(todayIndex)} x2={x(todayIndex)} y1={PAD.t} y2={PAD.t + plotH} stroke="rgba(255,255,255,0.14)" strokeWidth="1" strokeDasharray="2 3" /> : null}
        {target ? <line x1={target.x1} y1={target.y1} x2={target.x2} y2={target.y2} stroke="#8a8f98" strokeOpacity="0.55" strokeWidth="1" strokeDasharray="3 3" /> : null}
        {area("started") ? <path d={area("started")} fill="url(#cy-started)" /> : null}
        {area("completed") ? <path d={area("completed")} fill="url(#cy-completed)" /> : null}
        <path d={line("scope")} fill="none" stroke={SCOPE_COLOR} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" opacity={status === "upcoming" ? 0.6 : 1} />
        <path d={line("started")} fill="none" stroke={STARTED_COLOR} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
        <path d={line("completed")} fill="none" stroke={COMPLETED_COLOR} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
        {lastIndex >= 0 ? (
          <g>
            <circle cx={x(lastIndex)} cy={y(series[lastIndex]?.scope ?? 0)} r="2.5" fill="#0f1011" stroke={SCOPE_COLOR} strokeWidth="1.5" />
            <circle cx={x(lastIndex)} cy={y(series[lastIndex]?.started ?? 0)} r="2.5" fill="#0f1011" stroke={STARTED_COLOR} strokeWidth="1.5" />
            <circle cx={x(lastIndex)} cy={y(series[lastIndex]?.completed ?? 0)} r="2.5" fill="#0f1011" stroke={COMPLETED_COLOR} strokeWidth="1.5" />
          </g>
        ) : null}
        {hover != null ? <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={PAD.t + plotH} stroke="rgba(255,255,255,0.28)" strokeWidth="1" /> : null}
      </svg>
      {active ? (
        <div className="pointer-events-none absolute top-0 z-10 w-[132px] -translate-x-1/2 rounded-md border border-white/[0.08] bg-[#1c1d1f] px-2.5 py-2 text-[11px] shadow-xl" style={{ left: `${tipLeft}%` }}>
          <div className="mb-1 font-medium text-foreground">{shortDay(active.day)}</div>
          {(
            [
              ["Scope", active.scope, SCOPE_COLOR],
              ["Started", active.started, STARTED_COLOR],
              ["Completed", active.completed, COMPLETED_COLOR],
            ] as const
          ).map(([label, value, color]) => (
            <div key={label} className="flex items-center gap-1.5 py-px text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
              <span className="flex-1">{label}</span>
              <span className="tabular-nums text-foreground">{value ?? "–"}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
