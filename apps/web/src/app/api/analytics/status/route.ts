import { isAnalyticsResponse, requireAnalyticsReader } from "@/lib/analytics/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAnalyticsReader(request);
  if (isAnalyticsResponse(auth)) return auth;
  const { analyticsStatus } = await import("@cline/integrations");
  return Response.json(analyticsStatus());
}
