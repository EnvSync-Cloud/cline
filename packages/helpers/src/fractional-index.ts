import { generateKeyBetween as between } from "fractional-indexing";

/** Kanbi-style fractional rank. `before` / `after` are neighbor keys, or null at the ends. */
export function generateKeyBetween(before: string | null, after: string | null): string {
  try {
    return between(before, after);
  } catch {
    return between(before, null);
  }
}
