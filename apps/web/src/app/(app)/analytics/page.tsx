import { AnalyticsPanel } from "@/components/analytics/analytics-panel";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const { analyticsStatus } = await import("@cline/integrations");
  return <AnalyticsPanel status={analyticsStatus()} />;
}
