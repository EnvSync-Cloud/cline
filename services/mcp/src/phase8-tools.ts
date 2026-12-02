import { IMPORT_SOURCES, USAGE_METRICS } from "@cline/config";
import { getExportJob, getImportJob, listExportJobs, listImportJobs, listUsageLimits, loadUsageDashboard, setUsageLimit } from "@cline/db";
import { createWorkspaceExport, runImport } from "@cline/integrations";
import { recordAudit } from "@cline/integrations";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { requireAdmin } from "./actor.js";

const uuid = z.string().uuid();

function jsonText(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function failure(error: unknown) {
  return { isError: true as const, content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Tool failed" }] };
}

async function audited(action: string, entityType: string, entityId: string, metadata?: Record<string, unknown>) {
  const actor = requireAdmin();
  await recordAudit({ actorId: actor.id, action, entityType, entityId, metadata });
}

export function registerPhase8Tools(server: McpServer) {
  server.tool(
    "get_usage",
    "Workspace usage series, per-user totals, limits, and logged-time rollups. Admin only.",
    { from: z.string().optional(), to: z.string().optional(), metric: z.enum(USAGE_METRICS).optional(), userId: uuid.optional() },
    async ({ from, to, metric, userId }) => {
      try {
        requireAdmin();
        return jsonText(await loadUsageDashboard({ from, to, metric, userId }));
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "list_usage_limits",
    "List soft and hard usage limits. Admin only.",
    {},
    async () => {
      try {
        requireAdmin();
        return jsonText(await listUsageLimits());
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "set_usage_limit",
    "Set a usage limit. Pass null to clear a side. Admin only.",
    { metric: z.enum(USAGE_METRICS), softLimit: z.number().int().nonnegative().nullable(), hardLimit: z.number().int().nonnegative().nullable() },
    async ({ metric, softLimit, hardLimit }) => {
      try {
        requireAdmin();
        await setUsageLimit(metric, softLimit, hardLimit);
        await audited("usage.limit_updated", "usage_limit", metric, { softLimit, hardLimit });
        return jsonText(await listUsageLimits());
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "start_workspace_export",
    "Start a full JSON workspace export. Secrets are omitted unless includeSecrets is true. Returns the job, not the file. Admin only.",
    { includeSecrets: z.boolean().optional() },
    async ({ includeSecrets }) => {
      try {
        const actor = requireAdmin();
        const job = await createWorkspaceExport({ requestedBy: actor.id, includeSecrets: includeSecrets === true });
        await audited("export.created", "export_job", job.id, { includeSecrets: includeSecrets === true, storage: job.storage });
        return jsonText({ id: job.id, status: job.status, storage: job.storage, counts: job.tables, downloadPath: `/api/export/${job.id}/download` });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("get_workspace_export", "Export job status and table counts. Does not return the JSON body. Admin only.", { id: uuid }, async ({ id }) => {
    try {
      requireAdmin();
      const job = await getExportJob(id);
      if (!job) return failure(new Error("Export not found"));
      return jsonText({ ...job, downloadPath: job.status === "ready" ? `/api/export/${job.id}/download` : null });
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("list_workspace_exports", "Recent workspace exports without file bodies. Admin only.", {}, async () => {
    try {
      requireAdmin();
      const jobs = await listExportJobs(20);
      return jsonText(jobs.map((job) => ({ id: job.id, status: job.status, storage: job.storage, createdAt: job.createdAt, downloadPath: job.status === "ready" ? `/api/export/${job.id}/download` : null })));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool(
    "preview_import",
    "Dry-run a Jira or Linear JSON/CSV export. Writes an import job only. Admin only.",
    { source: z.enum(IMPORT_SOURCES), fileText: z.string(), fileName: z.string().optional(), includeSprints: z.boolean().optional() },
    async ({ source, fileText, fileName, includeSprints }) => {
      try {
        const actor = requireAdmin();
        const job = await runImport({ source, mode: "dry_run", fileText, fileName, includeSprints, actorId: actor.id });
        await audited("import.previewed", "import_job", job.id, { source, status: job.status });
        return jsonText(job);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool(
    "run_import",
    "Import a Jira or Linear JSON/CSV export. Re-runs are idempotent. Admin only.",
    { source: z.enum(IMPORT_SOURCES), fileText: z.string(), fileName: z.string().optional(), includeSprints: z.boolean().optional() },
    async ({ source, fileText, fileName, includeSprints }) => {
      try {
        const actor = requireAdmin();
        const job = await runImport({ source, mode: "import", fileText, fileName, includeSprints, actorId: actor.id });
        await audited(job.status === "failed" ? "import.failed" : "import.completed", "import_job", job.id, { source, status: job.status });
        return jsonText(job);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.tool("list_import_jobs", "Recent Jira and Linear import jobs. Admin only.", {}, async () => {
    try {
      requireAdmin();
      return jsonText(await listImportJobs(20));
    } catch (error) {
      return failure(error);
    }
  });

  server.tool("get_import_job", "One import job, including preview stats. Admin only.", { id: uuid }, async ({ id }) => {
    try {
      requireAdmin();
      const job = await getImportJob(id);
      if (!job) return failure(new Error("Import not found"));
      return jsonText(job);
    } catch (error) {
      return failure(error);
    }
  });
}
