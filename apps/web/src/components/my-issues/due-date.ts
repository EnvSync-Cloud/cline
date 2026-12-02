/** Tiny natural-language due date parser for the inline due date popover (Linear "Try: 24h, 7 days, Feb 9"). */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_LABEL = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function startOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function fromIsoDate(value: string): Date {
  return new Date(value.length >= 10 ? `${value.slice(0, 10)}T00:00:00` : value);
}

/** "Thu, Dec 3" (adds the year when it is not the current one). */
export function formatDue(value: string | Date): string {
  const date = typeof value === "string" ? fromIsoDate(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  const base = `${WEEKDAY[date.getDay()]}, ${MONTH_LABEL[date.getMonth()]} ${date.getDate()}`;
  return date.getFullYear() === new Date().getFullYear() ? base : `${base}, ${date.getFullYear()}`;
}

export function quickDates(now = new Date()) {
  const today = startOfDay(now);
  const day = today.getDay();
  const toFriday = (5 - day + 7) % 7;
  return {
    tomorrow: addDays(today, 1),
    endOfWeek: addDays(today, toFriday),
    inOneWeek: addDays(today, 7),
  };
}

function unitDays(amount: number, unit: string): number | null {
  if (/^(h|hr|hrs|hour|hours)$/.test(unit)) return Math.floor(amount / 24) + (amount % 24 > 0 ? 1 : 0);
  if (/^(d|day|days)$/.test(unit)) return amount;
  if (/^(w|wk|wks|week|weeks)$/.test(unit)) return amount * 7;
  return null;
}

/** Returns a local date for inputs like "tomorrow", "24h", "7 days", "in 2 weeks", "Feb 9", "9 feb", "fri", "2026-12-15". */
export function parseDueInput(input: string, now = new Date()): Date | null {
  const text = input.trim().toLowerCase().replace(/^in\s+/, "").replace(/\s+/g, " ");
  if (!text) return null;
  const today = startOfDay(now);
  if (text === "today" || text === "tod") return today;
  if (text === "tomorrow" || text === "tmr" || text === "tom") return addDays(today, 1);
  if (text === "next week") return addDays(today, 7);
  if (text === "next month") {
    const next = new Date(today);
    next.setMonth(next.getMonth() + 1);
    return next;
  }
  if (text === "end of week" || text === "end of this week" || text === "eow") return quickDates(now).endOfWeek;

  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    const date = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const relative = text.match(/^(\d+)\s*([a-z]+)$/);
  if (relative) {
    const amount = Number(relative[1]);
    const unit = relative[2] ?? "";
    if (/^(m|mo|mos|month|months)$/.test(unit)) {
      const next = new Date(today);
      next.setMonth(next.getMonth() + amount);
      return next;
    }
    const days = unitDays(amount, unit);
    if (days !== null) return addDays(today, days);
  }

  const monthFirst = text.match(/^([a-z]{3,9})\.?\s+(\d{1,2})(?:,?\s*(\d{4}))?$/);
  const dayFirst = text.match(/^(\d{1,2})\s+([a-z]{3,9})\.?(?:,?\s*(\d{4}))?$/);
  const parts = monthFirst ? { month: monthFirst[1], day: monthFirst[2], year: monthFirst[3] } : dayFirst ? { month: dayFirst[2], day: dayFirst[1], year: dayFirst[3] } : null;
  if (parts?.month && parts.day) {
    const month = MONTHS.indexOf(parts.month.slice(0, 3));
    if (month >= 0) {
      const explicitYear = parts.year ? Number(parts.year) : null;
      let date = new Date(explicitYear ?? today.getFullYear(), month, Number(parts.day));
      if (!explicitYear && date < today) date = new Date(today.getFullYear() + 1, month, Number(parts.day));
      return date.getDate() === Number(parts.day) ? date : null;
    }
  }

  const weekday = text.replace(/^next\s+/, "");
  const dayIndex = DAYS.indexOf(weekday.slice(0, 3));
  if (dayIndex >= 0 && /^[a-z]+$/.test(weekday) && weekday.length >= 3) {
    const delta = (dayIndex - today.getDay() + 7) % 7 || 7;
    return addDays(today, delta);
  }
  return null;
}
