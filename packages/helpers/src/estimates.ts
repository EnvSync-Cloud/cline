import { estimateAllowed, type EstimateScale } from "@cline/config/constants";

export function assertEstimate(scale: EstimateScale, value: number | null): void {
  if (value == null) return;
  if (scale === "none") throw new Error("This team does not use estimates.");
  if (!estimateAllowed(scale, value)) throw new Error("That estimate is not on this team's scale.");
}

export function pointsForEstimate(value: number | null): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.round(value);
}
