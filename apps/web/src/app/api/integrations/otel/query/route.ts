import { getAccountSession } from "@/lib/auth";
import { queryOtel } from "@cline/integrations";
import { z } from "zod";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  service: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export async function GET(request: Request) {
  const session = await getAccountSession();
  if (!session || session.user.status !== "active") return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    service: url.searchParams.get("service") || undefined,
    limit: url.searchParams.get("limit") || undefined,
  });
  if (!parsed.success) return Response.json({ error: "Invalid query" }, { status: 400 });
  if (parsed.data.service && !/^[\w .:@/-]{1,200}$/.test(parsed.data.service)) {
    return Response.json({ error: "Invalid service name" }, { status: 400 });
  }
  const overview = await queryOtel({ service: parsed.data.service, limit: parsed.data.limit }).catch((error: unknown) => ({
    configured: false,
    baseUrl: "",
    flavor: null,
    services: [] as string[],
    spans: [],
    error: error instanceof Error ? error.message : "Trace query failed",
  }));
  return Response.json({
    configured: overview.configured,
    flavor: overview.flavor,
    services: overview.services,
    spans: overview.spans,
    error: overview.error,
  });
}
