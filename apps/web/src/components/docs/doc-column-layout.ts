/** Document column geometry. Pixel values match the Tailwind classes below. */

/** Reading column. 768px outer − 32px padding on each side. */
export const DOC_COLUMN_MAX = 704;
export const DOC_PAD_X = 32;
export const DOC_READING_OUTER = 768;
/** Comment lane. 1072px outer − padding leaves 704px of column and 304px of lane. */
export const DOC_LANE_RESERVE = 304;
export const DOC_LANE_OUTER = 1072;
export const PROPERTIES_RAIL = 280;
/** Collapsed outline: `left-1` (4px) + `w-7` (28px) ends on the column padding. */
export const OUTLINE_LEFT = 4;
export const OUTLINE_WIDTH = 28;

export const DOC_FRAME_CLASS = "doc-frame w-full pb-32 pt-10";
export const DOC_ROW_READING_CLASS = "doc-reading-row relative mx-auto w-full max-w-[768px] px-8 py-8";
export const DOC_ROW_LANE_CLASS = "doc-lane-row relative mx-auto w-full max-w-[1072px] px-8 py-8";
export const DOC_COLUMN_READING_CLASS = "min-w-0 max-w-[704px]";
/** `doc-column` gains margin-right: 304px from globals.css once the doc area is 1072px wide. */
export const DOC_COLUMN_LANE_CLASS = "doc-column min-w-0 max-w-[704px]";
/** `doc-lane` sits over the properties rail until the doc area can hold the 304px gutter. */
export const DOC_LANE_CLASS = "doc-lane pointer-events-none absolute top-0 z-20 w-[280px]";
export const DOC_OUTLINE_NAV_CLASS = "pointer-events-auto absolute left-1 top-6";
export const DOC_OUTLINE_TICKS_CLASS = "flex max-h-[calc(100vh-10rem)] w-7 flex-col py-1 pl-1.5";

/** Editor and first-paint tables scroll inside the column instead of widening it. */
export const DOC_TABLE_FRAME_CLASS = "min-w-0 max-w-full overflow-x-auto rounded-lg border border-border";
export const DOC_TABLE_CLASS = "w-max min-w-full border-collapse text-left text-[14px] leading-6";
export const DOC_TABLE_CELL_CLASS = "min-w-24 border-b border-border px-3 py-2 align-top text-foreground/90 [overflow-wrap:anywhere]";
export const DOC_TABLE_HEAD_CLASS = "min-w-24 border-b border-border bg-muted/60 px-3 py-2 text-left font-medium text-foreground [overflow-wrap:anywhere]";

export function hasMarginLane(input: {
  threads: readonly { blockId: string; resolved: boolean }[];
  active: string | null;
  draft: { blockId: string } | null;
}): boolean {
  if (input.draft) return true;
  return input.threads.some((thread) => !thread.resolved || thread.blockId === input.active);
}

export function docRowClass(lane: boolean): string {
  return lane ? DOC_ROW_LANE_CLASS : DOC_ROW_READING_CLASS;
}

export function docColumnClass(lane: boolean): string {
  return lane ? DOC_COLUMN_LANE_CLASS : DOC_COLUMN_READING_CLASS;
}

export type Box = { left: number; right: number; width: number };

/**
 * Boxes inside the doc-chrome row (outline + column + properties), in pixels.
 * `chromeWidth` is that row, not the browser. The collapsed outline is measured;
 * its hover card is an overlay and is not part of this box.
 */
export function docChromeFrames(chromeWidth: number, lane: boolean): { column: Box; outline: Box; properties: Box; laneBox: Box | null } {
  const area = Math.max(0, chromeWidth - PROPERTIES_RAIL);
  const reserve = lane && area >= DOC_LANE_OUTER;
  const outerMax = lane ? DOC_LANE_OUTER : DOC_READING_OUTER;
  const outer = Math.min(outerMax, area);
  const outerLeft = Math.max(0, (area - outer) / 2);
  const content = Math.max(0, outer - DOC_PAD_X * 2);
  const columnWidth = Math.min(DOC_COLUMN_MAX, Math.max(0, content - (reserve ? DOC_LANE_RESERVE : 0)));
  const columnLeft = outerLeft + DOC_PAD_X;
  const propertiesLeft = chromeWidth - PROPERTIES_RAIL;
  const laneWidth = 280;
  const laneLeft = reserve ? outerLeft + outer - DOC_PAD_X - laneWidth : propertiesLeft;
  return {
    column: { left: columnLeft, right: columnLeft + columnWidth, width: columnWidth },
    outline: { left: OUTLINE_LEFT, right: OUTLINE_LEFT + OUTLINE_WIDTH, width: OUTLINE_WIDTH },
    properties: { left: propertiesLeft, right: chromeWidth, width: PROPERTIES_RAIL },
    laneBox: lane ? { left: laneLeft, right: laneLeft + laneWidth, width: laneWidth } : null,
  };
}
