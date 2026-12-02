const UNIT = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)/gi;

/** Bare numbers are minutes. `1h 30m`, `90m`, and `1:30` are accepted. */
export function parseDuration(input: string): number | null {
  const raw = input.trim().toLowerCase();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return Number(raw) * 60;
  const clock = raw.match(/^(\d+):(\d{1,2})$/);
  if (clock?.[1] && clock[2]) {
    const minutes = Number(clock[2]);
    if (minutes > 59) return null;
    return Number(clock[1]) * 3600 + minutes * 60;
  }
  let seconds = 0;
  let found = false;
  for (const match of raw.matchAll(UNIT)) {
    found = true;
    const amount = Number(match[1]);
    const unit = match[2] ?? "";
    if (unit.startsWith("h")) seconds += amount * 3600;
    else if (unit.startsWith("m")) seconds += amount * 60;
    else seconds += amount;
  }
  if (!found) return null;
  return Math.max(0, Math.round(seconds));
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours && minutes) return `${hours}h ${minutes}m`;
  if (hours) return `${hours}h`;
  if (minutes) return `${minutes}m`;
  return `${total}s`;
}
