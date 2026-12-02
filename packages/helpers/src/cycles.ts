import { CYCLE_MAX_WEEKS } from "@cline/config/constants";

const WEEKDAY: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export type CycleWindow = {
  startsAt: Date;
  endsAt: Date;
  status: "active" | "upcoming";
};

function part(parts: Intl.DateTimeFormatPart[], type: string): string {
  return parts.find((item) => item.type === type)?.value ?? "";
}

export function zonedYmd(date: Date, timeZone: string): { ymd: string; weekday: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const ymd = `${part(parts, "year")}-${part(parts, "month")}-${part(parts, "day")}`;
  return { ymd, weekday: WEEKDAY[part(parts, "weekday")] ?? 0 };
}

function tzOffsetMinutes(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const asUtc = Date.UTC(Number(part(parts, "year")), Number(part(parts, "month")) - 1, Number(part(parts, "day")), Number(part(parts, "hour")), Number(part(parts, "minute")), Number(part(parts, "second")));
  return Math.round((asUtc - date.getTime()) / 60_000);
}

export function zonedTime(ymd: string, timeZone: string): Date {
  const [year, month, day] = ymd.split("-").map(Number);
  const utc = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
  return new Date(utc.getTime() - tzOffsetMinutes(utc, timeZone) * 60_000);
}

export function addCalendarDays(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function daysBetween(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
}

/** Monday 2020-01-06 shifted onto the team's cycle start weekday. */
function anchorFor(startDay: number): string {
  const shift = ((startDay - 1) % 7 + 7) % 7;
  return addCalendarDays("2020-01-06", shift);
}

export function planCycleWindows(input: {
  now?: Date;
  timeZone: string;
  startDay: number;
  durationWeeks: number;
  cooldownWeeks: number;
  upcomingCount: number;
}): { windows: CycleWindow[]; cooldown: boolean } {
  const now = input.now ?? new Date();
  const durationWeeks = Math.min(CYCLE_MAX_WEEKS, Math.max(1, Math.trunc(input.durationWeeks)));
  const cooldownWeeks = Math.max(0, Math.trunc(input.cooldownWeeks));
  const upcomingCount = Math.max(0, Math.trunc(input.upcomingCount));
  const today = zonedYmd(now, input.timeZone).ymd;
  const cycleDays = durationWeeks * 7;
  const period = cycleDays + cooldownWeeks * 7;
  const elapsed = daysBetween(anchorFor(input.startDay), today);
  const mod = ((elapsed % period) + period) % period;
  const periodStart = addCalendarDays(today, -mod);
  const cooldown = mod >= cycleDays;
  const windows: CycleWindow[] = [];
  const total = (cooldown ? 0 : 1) + upcomingCount;
  for (let index = 0; index < total; index += 1) {
    const slot = (cooldown ? 1 : 0) + index;
    const start = addCalendarDays(periodStart, slot * period);
    const end = addCalendarDays(start, cycleDays);
    windows.push({
      startsAt: zonedTime(start, input.timeZone),
      endsAt: new Date(zonedTime(end, input.timeZone).getTime() - 1),
      status: !cooldown && index === 0 ? "active" : "upcoming",
    });
  }
  return { windows, cooldown };
}
