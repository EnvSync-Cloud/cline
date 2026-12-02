import { NOTIFICATION_EVENTS, type DigestFrequency, type NotificationChannel, type NotificationEvent } from "@cline/config";

export type ChannelToggles = {
  inApp: boolean;
  email: boolean;
  slack: boolean;
};

export type QuietHoursInput = {
  enabled: boolean;
  start: string | null;
  end: string | null;
  tz: string | null;
};

export type DeliveryPlan = {
  /** Channels that should leave now, unless deferUntil is set. */
  channels: NotificationChannel[];
  /** Email/Slack held for the daily or weekly digest. In-app is never digested. */
  digestChannels: Array<"email" | "slack">;
  /** When set, every channel waits until quiet hours end. */
  deferUntil: Date | null;
};

const DEFAULT_TOGGLES: ChannelToggles = { inApp: true, email: false, slack: false };

/** branch/PR links follow the PR review toggle. Webhook events follow team updates. */
export function preferenceEvent(type: string): NotificationEvent {
  if (type === "branch_linked" || type === "pr_linked") return "pr_review";
  if (type === "webhook_event") return "team_update";
  if ((NOTIFICATION_EVENTS as readonly string[]).includes(type)) return type as NotificationEvent;
  return "team_update";
}

export function isPriorityType(type: string): boolean {
  return type === "mention" || type === "assignment" || type === "due_date" || type === "pr_review" || type === "branch_linked" || type === "pr_linked";
}

function parseClock(value: string | null): number | null {
  if (!value) return null;
  const match = value.trim().match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match?.[1] || !match[2]) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function timeZoneOrUtc(tz: string | null): string {
  if (!tz) return "UTC";
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return "UTC";
  }
}

type Wall = { year: number; month: number; day: number; hour: number; minute: number };

function wallClock(date: Date, timeZone: string): Wall {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  return { year: read("year"), month: read("month"), day: read("day"), hour: read("hour"), minute: read("minute") };
}

function offsetMinutes(date: Date, timeZone: string): number {
  const wall = wallClock(date, timeZone);
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, 0);
  return Math.round((asUtc - date.getTime()) / 60000);
}

function zonedToUtc(wall: Wall, minuteOfDay: number, timeZone: string): Date {
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  const guess = new Date(Date.UTC(wall.year, wall.month - 1, wall.day, hour, minute, 0));
  const corrected = new Date(guess.getTime() - offsetMinutes(guess, timeZone) * 60000);
  return new Date(corrected.getTime() - offsetMinutes(corrected, timeZone) * 60000 + offsetMinutes(guess, timeZone) * 60000);
}

function addDays(wall: Wall, days: number): Wall {
  const date = new Date(Date.UTC(wall.year, wall.month - 1, wall.day + days));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(), hour: 0, minute: 0 };
}

export function quietHoursDeferral(quiet: QuietHoursInput, now: Date): Date | null {
  if (!quiet.enabled) return null;
  const start = parseClock(quiet.start);
  const end = parseClock(quiet.end);
  if (start == null || end == null || start === end) return null;
  const timeZone = timeZoneOrUtc(quiet.tz);
  const wall = wallClock(now, timeZone);
  const minute = wall.hour * 60 + wall.minute;
  const overnight = start > end;
  const inside = overnight ? minute >= start || minute < end : minute >= start && minute < end;
  if (!inside) return null;
  const endDay = overnight && minute >= start ? addDays(wall, 1) : wall;
  const deferUntil = zonedToUtc(endDay, end, timeZone);
  if (deferUntil.getTime() <= now.getTime()) return new Date(now.getTime() + 60_000);
  return deferUntil;
}

export function resolveDelivery(input: {
  toggles?: Partial<ChannelToggles> | null;
  quiet: QuietHoursInput;
  digest: DigestFrequency;
  now?: Date;
}): DeliveryPlan {
  const toggles: ChannelToggles = { ...DEFAULT_TOGGLES, ...(input.toggles ?? {}) };
  const now = input.now ?? new Date();
  const deferUntil = quietHoursDeferral(input.quiet, now);
  const digestChannels: Array<"email" | "slack"> = [];
  const channels: NotificationChannel[] = [];
  if (toggles.inApp) channels.push("in_app");
  if (toggles.email) {
    if (input.digest === "off") channels.push("email");
    else digestChannels.push("email");
  }
  if (toggles.slack) {
    if (input.digest === "off") channels.push("slack");
    else digestChannels.push("slack");
  }
  return { channels, digestChannels, deferUntil };
}

export function localHour(now: Date, timeZone: string | null): { hour: number; weekday: number } {
  const zone = timeZoneOrUtc(timeZone);
  const wall = wallClock(now, zone);
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short" }).format(now);
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { hour: wall.hour, weekday: map[weekday] ?? 1 };
}
