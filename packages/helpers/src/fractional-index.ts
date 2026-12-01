// TODO: fractional indexing helper for Kanban card & folder ordering.
// - Persist a fractional `rank` / `position` in Postgres (Kanbi-style).
// - Generate a key between two neighbors without rewriting the whole column.
// Left for local Grok CLI TeachX. Do not implement the algorithm here.

export function generateKeyBetween(_before: string | null, _after: string | null): string {
  throw new Error("Not implemented: fractional index generateKeyBetween");
}
