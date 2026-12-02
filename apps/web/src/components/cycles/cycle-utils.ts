export type CycleStatus = "upcoming" | "active" | "completed";

export type DayPoint = { day: string; scope: number; started: number; completed: number };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function dayOf(value: string | null | undefined): string | null {
  return value ? value.slice(0, 10) : null;
}

function parts(day: string): [number, number, number] {
  const [y, m, d] = day.split("-").map(Number);
  return [y ?? 1970, m ?? 1, d ?? 1];
}

export function dayNumber(day: string): number {
  const [y, m, d] = parts(day);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function dayFromNumber(value: number): string {
  return new Date(value * 86_400_000).toISOString().slice(0, 10);
}

/** "2026-12-01" → "Dec 1". Pure string math so server and client always agree. */
export function shortDay(day: string | null | undefined): string {
  if (!day) return "";
  const [, m, d] = parts(day);
  return `${MONTHS[m - 1] ?? ""} ${d}`;
}

export function dateRange(start: string | null, end: string | null): string {
  const a = dayOf(start);
  const b = dayOf(end);
  if (a && b) return `${shortDay(a)} – ${shortDay(b)}`;
  return a ? `From ${shortDay(a)}` : b ? `Until ${shortDay(b)}` : "No dates";
}

export function statusLabel(status: string): string {
  return status === "active" ? "Active" : status === "completed" ? "Completed" : "Upcoming";
}

export function pct(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

export function cycleTitle(cycle: { name: string; number: number | null }): string {
  return cycle.name?.trim() || (cycle.number ? `Cycle ${cycle.number}` : "Cycle");
}

export function enumerateDays(start: string, end: string, cap = 120): string[] {
  const from = dayNumber(start);
  const to = Math.min(dayNumber(end), from + cap - 1);
  const out: string[] = [];
  for (let i = from; i <= Math.max(from, to); i += 1) out.push(dayFromNumber(i));
  return out;
}

const AVATAR_TONES = ["#5e6ad2", "#26b5ce", "#f2994a", "#bb87fc", "#4cb782", "#eb5757", "#e5a30f", "#6f7bf7"];

export function toneFor(value: string): string {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length] ?? "#5e6ad2";
}

export function initialsOf(name: string): string {
  return (
    name
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

/** 0 = Sunday … 6 = Saturday. 1970-01-01 was a Thursday. */
export function weekdayOf(day: string): number {
  return (((dayNumber(day) + 4) % 7) + 7) % 7;
}

export function isWeekend(day: string): boolean {
  const weekday = weekdayOf(day);
  return weekday === 0 || weekday === 6;
}

/** Weekdays from `from` through `to`, inclusive. */
export function weekdaysBetween(from: string, to: string): number {
  const a = dayNumber(from);
  const b = dayNumber(to);
  let count = 0;
  for (let i = a; i <= b; i += 1) if (!isWeekend(dayFromNumber(i))) count += 1;
  return count;
}
