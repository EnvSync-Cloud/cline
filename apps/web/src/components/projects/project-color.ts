/** Distinct project swatches when every project still has the default indigo and no icon. */

const DEFAULT_PROJECT_COLOR = "#5e6ad2";

const PALETTE = ["#4cb782", "#f2c94c", "#26b5ce", "#f2994a", "#bb87fc", "#eb5757", "#6fcf97", "#e57ad0", "#2d9cdb", "#95a2b3"];

export function projectAccent(id: string, color?: string | null, icon?: string | null): string {
  const stored = (color ?? "").trim();
  const customized = stored.length > 0 && stored.toLowerCase() !== DEFAULT_PROJECT_COLOR;
  if (icon || customized) return stored || DEFAULT_PROJECT_COLOR;
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (Math.imul(hash, 33) + id.charCodeAt(index)) >>> 0;
  return PALETTE[hash % PALETTE.length] ?? PALETTE[0]!;
}

export function isPaletteAccent(color: string): boolean {
  return PALETTE.includes(color);
}
