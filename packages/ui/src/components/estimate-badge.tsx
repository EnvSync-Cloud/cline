import { estimateLabel, type EstimateScale } from "@cline/config/constants";
import { cn } from "../cn";

function EstimateBadge({ scale, value, className }: { scale: EstimateScale; value: number | null; className?: string }) {
  return <span className={cn("rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-secondary-foreground", className)}>{estimateLabel(scale, value)}</span>;
}

export { EstimateBadge };
