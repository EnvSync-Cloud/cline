import { isAnalyticsResponse, requireAnalyticsReader } from "@/lib/analytics/http";
import { getRedis } from "@cline/cache";
import { takeRateLimit } from "@cline/helpers";
import { z } from "zod";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  query: z.string().trim().min(1).max(20_000),
  limit: z.number().int().min(1).max(1000).optional(),
});

export async function POST(request: Request) {
  const auth = await requireAnalyticsReader(request);
  if (isAnalyticsResponse(auth)) return auth;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Send a single HogQL query." }, { status: 400 });

  let store: Awaited<ReturnType<typeof getRedis>> | null = null;
  try {
    const redis = await getRedis();
    store = redis.available ? redis : null;
  } catch {
    store = null;
  }
  const limit = await takeRateLimit({ key: `analytics:hogql:${auth.user.id}`, limit: 30, windowSeconds: 60, store });
  if (!limit.allowed) {
    return Response.json({ error: "Too many analytics queries. Try again shortly." }, { status: 429, headers: { "retry-after": String(limit.retryAfter) } });
  }

  const query = parsed.data.query;
  const { HogQLError, recordAudit, runHogQLQuery } = await import("@cline/integrations");
  try {
    const result = await runHogQLQuery(query, parsed.data.limit);
    await recordAudit({
      actorId: auth.user.id,
      action: "analytics.hogql_query",
      entityType: "analytics",
      entityId: auth.user.id,
      metadata: { configured: result.configured, query: query.slice(0, 500) },
    });
    return Response.json(result);
  } catch (error) {
    const message = error instanceof HogQLError ? error.message : "Analytics query failed.";
    const status = error instanceof HogQLError ? error.status : 502;
    await recordAudit({
      actorId: auth.user.id,
      action: "analytics.hogql_query",
      entityType: "analytics",
      entityId: auth.user.id,
      metadata: { error: message, query: query.slice(0, 500) },
    });
    return Response.json({ error: message }, { status });
  }
}
