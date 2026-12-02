import { getSession } from "@/lib/auth";
import { getImportJob } from "@cline/db";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await context.params;
  const job = await getImportJob(id).catch(() => null);
  if (!job) return Response.json({ error: "Import not found" }, { status: 404 });
  return Response.json({ id: job.id, source: job.source, status: job.status, mode: job.mode, stats: job.stats, error: job.error, createdAt: job.createdAt, finishedAt: job.finishedAt });
}
