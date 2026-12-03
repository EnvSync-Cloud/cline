/** Pure helpers for the issues board density pass. No IO. */

export type BoardSlice = "active" | "backlog" | "all";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Active = unstarted + started (Todo, In Progress).
 * Backlog = backlog only.
 * All issues = every workflow column.
 * Canceled states share the Done legacy bucket, so they stay out of Active.
 */
export function columnInSlice(legacy: string, slice: BoardSlice): boolean {
  if (slice === "all") return true;
  if (slice === "backlog") return legacy === "Backlog";
  return legacy === "Todo" || legacy === "In Progress";
}

/** Overdue is red, due within 7 days is amber, anything later is neutral. */
export function dueTone(due: string | null | undefined, now = new Date()): "overdue" | "soon" | "later" | "none" {
  if (!due) return "none";
  const day = due.slice(0, 10);
  const end = new Date(`${day}T23:59:59`);
  if (Number.isNaN(end.getTime())) return "none";
  const days = (end.getTime() - now.getTime()) / 86_400_000;
  if (days < 0) return "overdue";
  if (days <= 7) return "soon";
  return "later";
}

/** "Dec 3". Date-only strings stay on that calendar day in local time. */
export function createdLabel(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value.length === 10 ? `${value}T00:00:00` : value) : value;
  if (Number.isNaN(date.getTime())) return "";
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
}
