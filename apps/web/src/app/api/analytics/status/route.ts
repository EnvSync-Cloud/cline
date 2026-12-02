import { isAnalyticsResponse, requireAnalyticsReader } from "@/lib/analytics/http";
import { analyticsStatus } from "@cline/integrations";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAnalyticsReader(request);
  if (isAnalyticsResponse(auth)) return auth;
  return Response.json(analyticsStatus());
}
