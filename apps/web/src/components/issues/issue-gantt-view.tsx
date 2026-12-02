"use client";

import { StatusIcon, UserDot } from "@/components/issues/status-icon";
import { NativeStatusBadge } from "@/components/issues/view-switcher";
import { updateIssueAction } from "@/lib/actions";
import { CANONICAL_ICON_NAME, CANONICAL_LABEL, CANONICAL_ORDER, normalizeIssueStatus, type CanonicalKey, type StatusMode, type WorkflowMap } from "@/lib/canonical-status";
import { cn, toast } from "@cline/ui";
import { CalendarPlus, ChevronDown, Crosshair } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

/** Normalized issue shape every host page maps into (BoardIssue, IssueRow, ViewListRow). */
export type GanttIssue = {
  id: string;
  key: string;
  title: string;
  statusName: string;
  workflowStateId?: string | null;
  boardId?: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  dueDate: string | null;
  createdAt: string;
};

export type GanttGroupBy = "status" | "assignee" | "none";
export type GanttZoom = "week" | "month";

type Props = {
  issues: GanttIssue[];
  /** Workflow index for canonical/native status grouping. */
  workflowMap?: WorkflowMap | null;
  statusMode?: StatusMode;
  /** Native state order (names), e.g. the board workflow; unknown names are appended. */
  nativeOrder?: string[];
  groupBy?: GanttGroupBy;
  onGroupByChange?: (value: GanttGroupBy) => void;
  onOpen?: (issue: GanttIssue) => void;
  /** Lets the host keep its own issue state in sync after a successful reschedule. */
  onDueDateChange?: (id: string, dueDate: string | null) => void;
  className?: string;
};

const DAY_MS = 86_400_000;
const SIDEBAR = 264;
const ROW_H = 32;
const ZOOM_PX: Record<GanttZoom, number> = { week: 30, month: 9 };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Day numbers are UTC-midnight based so DST never shifts a bar. */
function dayOf(y: number, m: number, d: number): number {
  return Math.floor(Date.UTC(y, m, d) / DAY_MS);
}
function dayFromIso(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (match) return dayOf(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : dayOf(date.getFullYear(), date.getMonth(), date.getDate());
}
function dayFromTimestamp(value: string): number | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : dayOf(date.getFullYear(), date.getMonth(), date.getDate());
}
function dateOf(day: number): Date {
  return new Date(day * DAY_MS);
}
function isoOf(day: number): string {
  return dateOf(day).toISOString().slice(0, 10);
}
function labelOf(day: number): string {
  const date = dateOf(day);
  return `${WEEKDAYS[date.getUTCDay()]}, ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}
function shortOf(day: number): string {
  const date = dateOf(day);
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}`;
}
function todayDay(): number {
  const now = new Date();
  return dayOf(now.getFullYear(), now.getMonth(), now.getDate());
}

const BAR_TONE: Record<CanonicalKey, { bar: string; text: string; dot: string }> = {
  backlog: { bar: "border-[#4b4f57] bg-[#2a2c31]", text: "text-[#b4b8bf]", dot: "bg-ink-faint" },
  unstarted: { bar: "border-[#596070] bg-[#30343d]", text: "text-[#d0d4db]", dot: "bg-[#9aa1ad]" },
  started: { bar: "border-[#5e6ad2] bg-[#5e6ad2]/30", text: "text-[#dfe2ff]", dot: "bg-[#5e6ad2]" },
  completed: { bar: "border-[#3d8f6a] bg-[#1f4a3a]", text: "text-[#b7ecd2]", dot: "bg-[#4cb782]" },
  canceled: { bar: "border-[#7a3e3e] bg-[#3d2526]", text: "text-[#e5b5b5] line-through decoration-white/30", dot: "bg-[#c25b5b]" },
};

type Span = { start: number; end: number };
type Drag = { id: string; mode: "move" | "resize"; originX: number; base: Span; delta: number; moved: boolean };
type Row = GanttIssue & { canonical: CanonicalKey; nativeLabel: string; differs: boolean; workflowName: string | null; span: Span | null };
type Group = { id: string; title: string; icon: { kind: "status"; name: string } | { kind: "user"; name: string } | null; subtitle?: string | null; rows: Row[] };

/**
 * Bar span: there is no `startDate` column, so the bar ends on `dueDate` and starts at
 * `createdAt` (clamped to a 14-day window), or a sensible 3-day default when the issue
 * was created on/after its due date. A local length override keeps a dragged/resized bar's
 * length stable for the session.
 */
function spanFor(issue: GanttIssue, lengthOverride?: number): Span | null {
  if (!issue.dueDate) return null;
  const end = dayFromIso(issue.dueDate);
  if (end === null) return null;
  if (lengthOverride && lengthOverride > 0) return { start: end - lengthOverride + 1, end };
  const created = dayFromTimestamp(issue.createdAt);
  const start = created !== null && created < end ? Math.max(created, end - 13) : end - 2;
  return { start, end };
}

export function IssueGanttView({ issues, workflowMap, statusMode = "native", nativeOrder, groupBy: groupByProp, onGroupByChange, onOpen, onDueDateChange, className }: Props) {
  const router = useRouter();
  const [groupByLocal, setGroupByLocal] = useState<GanttGroupBy>(groupByProp ?? "status");
  const groupBy = groupByProp ?? groupByLocal;
  const setGroupBy = (value: GanttGroupBy) => {
    setGroupByLocal(value);
    onGroupByChange?.(value);
  };
  const [zoom, setZoom] = useState<GanttZoom>("week");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [dueOverride, setDueOverride] = useState<Record<string, string | null>>({});
  const [lengths, setLengths] = useState<Record<string, number>>({});
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState<{ id: string; day: number } | null>(null);
  const [tip, setTip] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const today = useMemo(() => todayDay(), []);
  const px = ZOOM_PX[zoom];

  // Drop optimistic overrides once the host data catches up.
  useEffect(() => {
    setDueOverride((current) => {
      const next: Record<string, string | null> = {};
      for (const [id, due] of Object.entries(current)) {
        const issue = issues.find((item) => item.id === id);
        if (issue && issue.dueDate !== due) next[id] = due;
      }
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });
  }, [issues]);

  const rows = useMemo<Row[]>(
    () =>
      issues.map((issue) => {
        const due = issue.id in dueOverride ? dueOverride[issue.id]! : issue.dueDate;
        const merged = { ...issue, dueDate: due };
        const status = normalizeIssueStatus({ workflowStateId: issue.workflowStateId, statusName: issue.statusName, boardId: issue.boardId }, workflowMap);
        return { ...merged, canonical: status.canonicalKey, nativeLabel: status.nativeLabel, differs: status.differs, workflowName: status.workflowName, span: spanFor(merged, lengths[issue.id]) };
      }),
    [issues, dueOverride, lengths, workflowMap],
  );

  const groups = useMemo<Group[]>(() => {
    const byDue = (a: Row, b: Row) => (a.span?.end ?? Number.MAX_SAFE_INTEGER) - (b.span?.end ?? Number.MAX_SAFE_INTEGER) || a.key.localeCompare(b.key, undefined, { numeric: true });
    if (groupBy === "none") return [{ id: "all", title: "All issues", icon: null, rows: [...rows].sort(byDue) }];
    if (groupBy === "assignee") {
      const map = new Map<string, Group>();
      for (const row of rows) {
        const id = row.assigneeId ?? "__none";
        const group = map.get(id) ?? { id: `a:${id}`, title: row.assigneeName ?? "No assignee", icon: row.assigneeId ? { kind: "user" as const, name: row.assigneeName ?? "?" } : null, rows: [] };
        group.rows.push(row);
        map.set(id, group);
      }
      return [...map.values()]
        .sort((a, b) => (a.id === "a:__none" ? 1 : b.id === "a:__none" ? -1 : a.title.localeCompare(b.title)))
        .map((group) => ({ ...group, rows: group.rows.sort(byDue) }));
    }
    if (statusMode === "unified") {
      return CANONICAL_ORDER.map((key) => ({
        id: `c:${key}`,
        title: CANONICAL_LABEL[key],
        icon: { kind: "status" as const, name: CANONICAL_ICON_NAME[key] },
        rows: rows.filter((row) => row.canonical === key).sort(byDue),
      })).filter((group) => group.rows.length > 0);
    }
    const order = [...(nativeOrder ?? [])];
    const map = new Map<string, Group>();
    for (const row of rows) {
      const id = `n:${row.workflowName ?? ""}:${row.nativeLabel.toLowerCase()}`;
      const group = map.get(id) ?? { id, title: row.nativeLabel, subtitle: row.workflowName, icon: { kind: "status" as const, name: row.nativeLabel }, rows: [] };
      group.rows.push(row);
      map.set(id, group);
    }
    const rank = (group: Group) => {
      const index = order.findIndex((name) => name.toLowerCase() === group.title.toLowerCase());
      const canonical = CANONICAL_ORDER.indexOf(group.rows[0]?.canonical ?? "unstarted");
      return index >= 0 ? index : 1000 + canonical * 10;
    };
    return [...map.values()].sort((a, b) => rank(a) - rank(b) || (a.subtitle ?? "").localeCompare(b.subtitle ?? "")).map((group) => ({ ...group, rows: group.rows.sort(byDue) }));
  }, [rows, groupBy, statusMode, nativeOrder]);

  const range = useMemo(() => {
    let min = today - 21;
    let max = today + 56;
    for (const row of rows) {
      if (!row.span) continue;
      min = Math.min(min, row.span.start - 7);
      max = Math.max(max, row.span.end + 14);
    }
    // Align to Monday for clean week ticks.
    const startWeekday = dateOf(min).getUTCDay();
    min -= (startWeekday + 6) % 7;
    return { start: min, days: max - min + 1 };
  }, [rows, today]);

  const width = range.days * px;
  const xOf = useCallback((day: number) => (day - range.start) * px, [range.start, px]);
  const scheduled = rows.filter((row) => row.span).length;

  const scrollToToday = useCallback(
    (behavior: ScrollBehavior = "smooth") => {
      const el = scroller.current;
      if (!el) return;
      el.scrollTo({ left: Math.max(0, xOf(today) - (el.clientWidth - SIDEBAR) / 3), behavior });
    },
    [today, xOf],
  );

  useLayoutEffect(() => {
    scrollToToday("auto");
  }, [zoom, scrollToToday]);

  async function persistDue(row: Row, nextDue: string | null, nextLength?: number) {
    const previousDue = row.dueDate;
    const previousLength = lengths[row.id];
    setDueOverride((current) => ({ ...current, [row.id]: nextDue }));
    if (nextLength !== undefined) setLengths((current) => ({ ...current, [row.id]: nextLength }));
    try {
      await updateIssueAction({ id: row.id, dueDate: nextDue });
      onDueDateChange?.(row.id, nextDue);
    } catch (error) {
      setDueOverride((current) => ({ ...current, [row.id]: previousDue }));
      setLengths((current) => {
        const copy = { ...current };
        if (previousLength === undefined) delete copy[row.id];
        else copy[row.id] = previousLength;
        return copy;
      });
      toast("Could not reschedule issue", error instanceof Error ? error.message : "Try again.");
    }
  }

  function open(row: Row) {
    if (onOpen) onOpen(row);
    else router.push(`/issues/${row.key}`);
  }

  function beginDrag(event: ReactPointerEvent<HTMLElement>, row: Row, mode: Drag["mode"]) {
    if (!row.span || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const next: Drag = { id: row.id, mode, originX: event.clientX, base: row.span, delta: 0, moved: false };
    dragRef.current = next;
    setDrag(next);
  }

  function moveDrag(event: ReactPointerEvent<HTMLElement>) {
    const current = dragRef.current;
    if (!current) return;
    const dx = event.clientX - current.originX;
    let delta = Math.round(dx / px);
    if (current.mode === "resize") delta = Math.max(delta, current.base.start - current.base.end);
    const next = { ...current, delta, moved: current.moved || Math.abs(dx) > 3 };
    if (next.delta !== current.delta || next.moved !== current.moved) {
      dragRef.current = next;
      setDrag(next);
    }
  }

  function endDrag(row: Row) {
    const current = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!current) return;
    if (!current.moved) {
      if (current.mode === "move") open(row);
      return;
    }
    if (current.delta === 0) return;
    const length = current.base.end - current.base.start + 1;
    if (current.mode === "move") void persistDue(row, isoOf(current.base.end + current.delta), length);
    else void persistDue(row, isoOf(current.base.end + current.delta), length + current.delta);
  }

  function previewSpan(row: Row): Span | null {
    if (!row.span) return null;
    if (!drag || drag.id !== row.id) return row.span;
    return drag.mode === "move" ? { start: drag.base.start + drag.delta, end: drag.base.end + drag.delta } : { start: drag.base.start, end: drag.base.end + drag.delta };
  }

  function dayAt(event: ReactPointerEvent<HTMLElement>): number {
    const rect = event.currentTarget.getBoundingClientRect();
    return range.start + Math.floor((event.clientX - rect.left) / px);
  }

  // Header ticks.
  const months: { day: number; label: string }[] = [];
  const ticks: { day: number; label: string; strong: boolean }[] = [];
  const weekends: number[] = [];
  for (let i = 0; i < range.days; i += 1) {
    const day = range.start + i;
    const date = dateOf(day);
    const dom = date.getUTCDate();
    const dow = date.getUTCDay();
    if (dom === 1 || i === 0) months.push({ day, label: `${MONTHS_LONG[date.getUTCMonth()]} ${date.getUTCFullYear()}` });
    if (dow === 0 || dow === 6) weekends.push(day);
    if (zoom === "week") ticks.push({ day, label: String(dom), strong: dow === 1 });
    else if (dow === 1) ticks.push({ day, label: String(dom), strong: true });
  }

  const bodyHeight = groups.reduce((sum, group) => sum + 30 + (collapsed.has(group.id) ? 0 : group.rows.length * ROW_H), 0);

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col bg-surface-base text-[13px]", className)} data-testid="issue-gantt-view">
      <div className="flex h-10 shrink-0 items-center gap-3 border-b border-white/[0.06] bg-surface-base px-4">
        <Segmented
          label="Group by"
          value={groupBy}
          options={[
            ["status", "Status"],
            ["assignee", "Assignee"],
            ["none", "None"],
          ]}
          onChange={(value) => setGroupBy(value as GanttGroupBy)}
          testId="gantt-group-by"
        />
        <Segmented
          label="Zoom"
          value={zoom}
          options={[
            ["week", "Week"],
            ["month", "Month"],
          ]}
          onChange={(value) => setZoom(value as GanttZoom)}
          testId="gantt-zoom"
        />
        <button type="button" onClick={() => scrollToToday()} className="inline-flex h-6 items-center gap-1.5 rounded-md border border-white/[0.08] px-2 text-[12px] text-muted-foreground transition-colors hover:bg-white/[0.05] hover:text-foreground" data-testid="gantt-today">
          <Crosshair className="h-3 w-3" />
          Today
        </button>
        <span className="flex-1" />
        <div className="hidden items-center gap-3 text-[12px] text-muted-foreground md:flex">
          {(["unstarted", "started", "completed", "canceled"] as const).map((key) => (
            <span key={key} className="inline-flex items-center gap-1.5">
              <span className={cn("h-2 w-2 rounded-sm", BAR_TONE[key].dot)} />
              {CANONICAL_LABEL[key]}
            </span>
          ))}
        </div>
        <span className="rounded-full bg-white/[0.05] px-2 py-0.5 text-[12px] tabular-nums text-muted-foreground" data-testid="gantt-counts">
          {scheduled} scheduled · {rows.length - scheduled} unscheduled
        </span>
      </div>

      <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto overscroll-x-contain">
        <div className="relative" style={{ width: SIDEBAR + width, minHeight: "100%" }}>
          {/* Header */}
          <div className="sticky top-0 z-30 flex h-[46px] border-b border-white/[0.06] bg-surface-base">
            <div className="sticky left-0 z-40 flex shrink-0 items-end border-r border-white/[0.06] bg-surface-base px-4 pb-1.5 text-[12px] text-muted-foreground" style={{ width: SIDEBAR }}>
              {rows.length} {rows.length === 1 ? "issue" : "issues"}
            </div>
            <div className="relative shrink-0" style={{ width }} data-testid="gantt-date-header">
              {months.map((month) => (
                <div key={month.day} className="absolute top-0 flex h-[22px] items-center border-l border-white/[0.06] pl-2 text-[12px] font-medium text-foreground/90" style={{ left: xOf(month.day) }}>
                  <span className="whitespace-nowrap">{month.label}</span>
                </div>
              ))}
              {ticks.map((tick) => (
                <div
                  key={tick.day}
                  className={cn("absolute bottom-0 flex h-[22px] items-center justify-center text-[11px] tabular-nums", tick.day === today ? "font-semibold text-white" : weekends.includes(tick.day) ? "text-muted-foreground/50" : "text-muted-foreground")}
                  style={{ left: xOf(tick.day), width: zoom === "week" ? px : px * 7 }}
                >
                  {zoom === "month" ? <span className="absolute left-0 h-2 border-l border-white/[0.08]" /> : null}
                  <span className={cn(zoom === "month" && "pl-1", tick.day === today && "rounded-[4px] bg-[#eb5757] px-1 leading-[16px] text-white")}>{tick.label}</span>
                </div>
              ))}
              {zoom === "month" ? (
                <div className="absolute bottom-[3px] z-10 -translate-x-1/2 rounded-[4px] bg-[#eb5757] px-1 text-[10px] font-medium leading-[16px] text-white" style={{ left: xOf(today) + px / 2 }}>
                  Today
                </div>
              ) : null}
            </div>
          </div>

          {/* Background: weekend shading + today line */}
          <div className="pointer-events-none absolute z-0" style={{ left: SIDEBAR, top: 46, width, height: Math.max(bodyHeight, 0) }} aria-hidden>
            {weekends.map((day) => (
              <div key={day} className="absolute top-0 h-full bg-white/[0.018]" style={{ left: xOf(day), width: px }} />
            ))}
          </div>
          <div className="pointer-events-none absolute z-20 w-px bg-[#eb5757]/80" style={{ left: SIDEBAR + xOf(today) + px / 2, top: 44, height: bodyHeight + 2 }} data-testid="gantt-today-line" aria-hidden />

          {/* Body */}
          {groups.map((group) => {
            const isOpen = !collapsed.has(group.id);
            return (
              <div key={group.id} data-testid="gantt-group">
                <div className="sticky z-10 flex h-[30px] border-b border-white/[0.05] bg-surface-panel" style={{ top: 46 }}>
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsed((current) => {
                        const next = new Set(current);
                        if (next.has(group.id)) next.delete(group.id);
                        else next.add(group.id);
                        return next;
                      })
                    }
                    aria-expanded={isOpen}
                    className="sticky left-0 z-10 flex shrink-0 items-center gap-2 border-r border-white/[0.06] bg-surface-panel px-3 text-left"
                    style={{ width: SIDEBAR }}
                    data-testid="gantt-group-header"
                  >
                    <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", !isOpen && "-rotate-90")} />
                    {group.icon?.kind === "status" ? <StatusIcon name={group.icon.name} /> : group.icon?.kind === "user" ? <UserDot name={group.icon.name} /> : null}
                    <span className="truncate font-medium text-foreground">{group.title}</span>
                    {group.subtitle ? <span className="truncate text-[11px] text-muted-foreground/70">{group.subtitle}</span> : null}
                    <span className="text-[12px] tabular-nums text-muted-foreground">{group.rows.length}</span>
                  </button>
                  <div style={{ width }} />
                </div>
                {isOpen
                  ? group.rows.map((row) => {
                      const span = previewSpan(row);
                      const tone = BAR_TONE[row.canonical];
                      const dragging = drag?.id === row.id && drag.moved;
                      return (
                        <div key={`${group.id}:${row.id}`} className="group/row flex border-b border-white/[0.03] hover:bg-white/[0.015]" style={{ height: ROW_H }} data-testid="gantt-row">
                          <button
                            type="button"
                            onClick={() => open(row)}
                            className="sticky left-0 z-10 flex shrink-0 items-center gap-2 border-r border-white/[0.06] bg-surface-base px-3 text-left group-hover/row:bg-surface-panel"
                            style={{ width: SIDEBAR }}
                          >
                            <StatusIcon name={statusMode === "unified" ? CANONICAL_ICON_NAME[row.canonical] : row.nativeLabel} />
                            <span className="w-[52px] shrink-0 truncate font-mono text-[11px] text-muted-foreground">{row.key}</span>
                            <span className="min-w-0 flex-1 truncate text-[13px] text-foreground/90">{row.title}</span>
                            {statusMode === "unified" && row.differs && groupBy === "status" ? <NativeStatusBadge label={row.nativeLabel} className="max-w-[72px] truncate" /> : null}
                            {row.span ? (
                              <span className={cn("shrink-0 text-[11px] tabular-nums", row.span.end < today && row.canonical !== "completed" && row.canonical !== "canceled" ? "text-[#eb5757]" : "text-muted-foreground")}>{shortOf(row.span.end)}</span>
                            ) : (
                              <span className="shrink-0 text-[11px] text-muted-foreground/60">—</span>
                            )}
                          </button>
                          <div
                            className={cn("relative shrink-0", !row.span && "cursor-copy")}
                            style={{ width }}
                            onPointerMove={(event) => {
                              if (!row.span) setHover({ id: row.id, day: dayAt(event) });
                            }}
                            onPointerLeave={() => setHover((current) => (current?.id === row.id ? null : current))}
                            onClick={(event) => {
                              if (row.span) return;
                              const rect = event.currentTarget.getBoundingClientRect();
                              const day = range.start + Math.floor((event.clientX - rect.left) / px);
                              void persistDue(row, isoOf(day));
                            }}
                            data-testid={row.span ? undefined : "gantt-unscheduled-lane"}
                          >
                            {span ? (
                              <div
                                role="button"
                                tabIndex={0}
                                aria-label={`${row.key} ${row.title}, ${labelOf(span.start)} – ${labelOf(span.end)}`}
                                onPointerDown={(event) => beginDrag(event, row, "move")}
                                onPointerMove={moveDrag}
                                onPointerUp={() => endDrag(row)}
                                onPointerCancel={() => {
                                  dragRef.current = null;
                                  setDrag(null);
                                }}
                                onPointerEnter={() => setTip(row.id)}
                                onPointerLeave={() => setTip((current) => (current === row.id ? null : current))}
                                onKeyDown={(event) => {
                                  if (event.key === "Enter") open(row);
                                }}
                                className={cn(
                                  "absolute top-[5px] flex h-[22px] touch-none select-none items-center gap-1.5 overflow-visible rounded-[5px] border px-2 text-[12px] transition-[box-shadow] duration-100",
                                  tone.bar,
                                  dragging ? "cursor-grabbing shadow-[0_0_0_1px_rgba(94,106,210,0.7),0_4px_14px_rgba(0,0,0,0.45)]" : "cursor-grab hover:shadow-[0_0_0_1px_rgba(255,255,255,0.12)]",
                                )}
                                style={{ left: xOf(span.start) + 1, width: Math.max((span.end - span.start + 1) * px - 2, 8) }}
                                data-testid="gantt-bar"
                              >
                                <span className={cn("min-w-0 truncate", tone.text)}>
                                  <span className="font-mono text-[11px] opacity-70">{row.key}</span> {(span.end - span.start + 1) * px > 120 ? row.title : null}
                                </span>
                                <span
                                  onPointerDown={(event) => beginDrag(event, row, "resize")}
                                  className="absolute inset-y-0 right-0 w-2 cursor-ew-resize rounded-r-[5px] hover:bg-white/[0.15]"
                                  aria-label="Resize due date"
                                  data-testid="gantt-resize"
                                />
                                {(span.end - span.start + 1) * px <= 120 ? <span className="pointer-events-none absolute left-full ml-2 max-w-[260px] truncate whitespace-nowrap text-[12px] text-muted-foreground">{row.title}</span> : null}
                                {dragging || tip === row.id ? (
                                  <span className="pointer-events-none absolute bottom-full left-0 z-30 mb-1.5 whitespace-nowrap rounded-md border border-white/[0.1] bg-surface-overlay px-2 py-1 text-[11px] text-foreground shadow-lg">
                                    <span className="font-mono text-muted-foreground">{row.key}</span> · {labelOf(span.start)} → <span className={dragging ? "text-[#aab2ff]" : undefined}>{labelOf(span.end)}</span>
                                    {dragging ? null : <span className="text-muted-foreground"> · due</span>}
                                  </span>
                                ) : null}
                              </div>
                            ) : hover?.id === row.id ? (
                              <div className="pointer-events-none absolute top-[5px] flex h-[22px] items-center gap-1 rounded-[5px] border border-dashed border-[#5e6ad2]/70 bg-[#5e6ad2]/10 px-1.5 text-[11px] text-[#aab2ff]" style={{ left: xOf(hover.day) + 1 }}>
                                <CalendarPlus className="h-3 w-3" />
                                <span className="whitespace-nowrap">Due {labelOf(hover.day)}</span>
                              </div>
                            ) : (
                              <div className="pointer-events-none absolute top-[5px] flex h-[22px] items-center gap-1 rounded-[5px] border border-dashed border-white/[0.12] px-1.5 text-[11px] text-muted-foreground/70 opacity-70 group-hover/row:opacity-100" style={{ left: xOf(today) + 4 }}>
                                <CalendarPlus className="h-3 w-3" />+ Schedule
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  : null}
              </div>
            );
          })}
          {groups.length === 0 ? (
            <div className="sticky left-0 flex flex-col items-center gap-1 py-24 text-center" style={{ width: "min(100%, 100vw)" }}>
              <p className="text-[14px] font-medium text-foreground">No issues to plot</p>
              <p className="text-[13px] text-muted-foreground">Issues in this view will appear on the timeline.</p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Segmented({ label, value, options, onChange, testId }: { label: string; value: string; options: (readonly [string, string])[]; onChange: (value: string) => void; testId?: string }) {
  return (
    <div className="flex items-center gap-1.5" data-testid={testId}>
      <span className="text-[12px] text-muted-foreground">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex items-center rounded-md bg-white/[0.04] p-0.5">
        {options.map(([id, text]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={value === id}
            data-value={id}
            onClick={() => onChange(id)}
            className={cn("inline-flex h-6 items-center rounded px-2 text-[12px] transition-colors", value === id ? "bg-white/[0.1] text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
