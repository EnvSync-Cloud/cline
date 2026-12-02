import { AnalyticsPanel } from "@/components/analytics/analytics-panel";
import { analyticsStatus } from "@cline/integrations";

export const dynamic = "force-dynamic";

export default function PostHogSettingsPage() {
  return <AnalyticsPanel status={analyticsStatus()} />;
}
