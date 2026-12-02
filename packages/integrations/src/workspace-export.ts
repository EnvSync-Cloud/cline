import { buildWorkspaceExport, completeExportJob, createExportJob, failExportJob, getExportJob, type ExportJobSummary } from "@cline/db";
import { uploadStoredObject, usesLocalStorage } from "./r2.js";

function failure(error: unknown): string {
  const message = error instanceof Error ? error.message : "Export failed";
  return message.replace(/(token|secret|password|api[_ -]?key)\s*[:=]\s*\S+/gi, "$1=[redacted]").slice(0, 500);
}

/** Admin JSON export. R2 when configured; otherwise the JSON stays on the job row. */
export async function createWorkspaceExport(input: { requestedBy: string; includeSecrets?: boolean }): Promise<ExportJobSummary> {
  const includeSecrets = input.includeSecrets === true;
  const id = await createExportJob(input.requestedBy, includeSecrets);
  try {
    const doc = await buildWorkspaceExport({ includeSecrets });
    const payload = JSON.stringify(doc);
    const body = Buffer.from(payload);
    let storage: "r2" | "database" = "database";
    let objectKey: string | null = null;
    let storedPayload: string | null = payload;
    if (!usesLocalStorage()) {
      objectKey = `exports/${new Date().toISOString().replace(/[:.]/g, "-")}-${id}.json`;
      try {
        await uploadStoredObject({ objectKey, contentType: "application/json", body });
        storage = "r2";
        storedPayload = null;
      } catch {
        storage = "database";
        objectKey = null;
        storedPayload = payload;
      }
    }
    await completeExportJob({ id, objectKey, sizeBytes: body.length, tables: doc.meta.counts, storage, payload: storedPayload });
  } catch (error) {
    await failExportJob(id, failure(error));
  }
  const job = await getExportJob(id);
  if (!job) throw new Error("Export job disappeared.");
  if (job.status === "failed") throw new Error(job.error || "Export failed");
  return job;
}
