import { applyScheduledUsage } from "../queries/usage.js";

export async function runUsageJob(): Promise<{ ran: boolean; flushed: number; bytes: number; files: number }> {
  return applyScheduledUsage();
}
