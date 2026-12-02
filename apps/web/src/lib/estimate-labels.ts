import { ESTIMATE_CHOICES, type EstimateScale } from "@cline/config";

const NAMES: Record<EstimateScale, string> = { none: "Not used", points: "Points", fibonacci: "Fibonacci", tshirt: "T-shirt", linear: "Linear" };

export function estimateName(scale: EstimateScale): string {
  return NAMES[scale];
}

export function estimateValues(scale: EstimateScale): string {
  return ESTIMATE_CHOICES[scale].map((choice) => choice.label).join(", ");
}

/** `Fibonacci (1, 2, 3, 5, 8, 13, 21)` or `Not used`. */
export function estimateSummary(scale: EstimateScale): string {
  return scale === "none" ? NAMES.none : `${NAMES[scale]} (${estimateValues(scale)})`;
}
