import { getSession } from "@/lib/auth";
import { getExportDownload } from "@cline/db";
import { createPresignedDownloadUrl, readStoredObject, recordAudit, usesLocalStorage } from "@cline/integrations";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (session.user.role !== "admin") return Response.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await context.params;
  const job = await getExportDownload(id).catch(() => null);
  if (!job) return Response.json({ error: "Export not found" }, { status: 404 });
  if (job.status !== "ready") return Response.json({ error: "Export is not ready" }, { status: 409 });
  await recordAudit({ actorId: session.user.id, action: "export.downloaded", entityType: "export_job", entityId: job.id, metadata: { storage: job.storage } });
  if (job.storage === "r2" && job.objectKey && !usesLocalStorage()) {
    try {
      const url = await createPresignedDownloadUrl(job.objectKey);
      return Response.redirect(url, 302);
    } catch {
      // Fall through to the stored JSON when R2 cannot sign a URL.
    }
  }
  if (job.payload) {
    return new Response(job.payload, {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="cline-export-${job.id}.json"`,
        "cache-control": "no-store",
      },
    });
  }
  if (job.objectKey) {
    const stored = await readStoredObject(job.objectKey).catch(() => null);
    if (stored) {
      return new Response(stored.body, {
        headers: {
          "content-type": stored.contentType || "application/json; charset=utf-8",
          "content-disposition": `attachment; filename="cline-export-${job.id}.json"`,
          "cache-control": "no-store",
        },
      });
    }
  }
  return Response.json({ error: "Export file is missing" }, { status: 404 });
}
