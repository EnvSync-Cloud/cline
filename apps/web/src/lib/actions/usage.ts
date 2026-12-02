"use server";

import { requireAdmin, audit } from "@/lib/action-context";
import { IMPORT_SOURCES, USAGE_METRICS, type ImportMode, type ImportSource } from "@cline/config";
import { runImport } from "@cline/integrations";
import { createWorkspaceExport } from "@cline/integrations";
import { setUsageLimit } from "@cline/db";
import { redirect } from "next/navigation";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong";
}

function limitOf(value: FormDataEntryValue | null): number | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  if (!/^\d+$/.test(text)) throw new Error("Limits must be empty or a non-negative integer.");
  return Number(text);
}

export async function setUsageLimitAction(formData: FormData) {
  await requireAdmin();
  const metric = String(formData.get("metric") ?? "");
  let error = "";
  try {
    if (!(USAGE_METRICS as readonly string[]).includes(metric)) throw new Error("Unknown usage metric.");
    const soft = limitOf(formData.get("soft"));
    const hard = limitOf(formData.get("hard"));
    await setUsageLimit(metric, soft, hard);
    await audit("usage.limit_updated", "usage_limit", metric, { soft, hard });
  } catch (caught) {
    error = messageOf(caught);
  }
  if (error) redirect(`/settings/administration/usage?error=${encodeURIComponent(error)}`);
  redirect("/settings/administration/usage?saved=1");
}

export async function startExportAction(formData: FormData) {
  const admin = await requireAdmin();
  const includeSecrets = formData.get("includeSecrets") === "on";
  let id = "";
  let error = "";
  try {
    const job = await createWorkspaceExport({ requestedBy: admin.id, includeSecrets });
    id = job.id;
    await audit("export.created", "export_job", job.id, { includeSecrets, storage: job.storage, tables: Object.keys(job.tables).length });
  } catch (caught) {
    error = messageOf(caught);
  }
  if (id) redirect(`/settings/administration/import-export?export=${id}`);
  redirect(`/settings/administration/import-export?error=${encodeURIComponent(error || "Export failed")}`);
}

export async function startImportAction(formData: FormData) {
  const admin = await requireAdmin();
  const source = String(formData.get("source") ?? "");
  const mode = String(formData.get("mode") ?? "dry_run");
  if (!(IMPORT_SOURCES as readonly string[]).includes(source)) redirect("/settings/administration/import-export?error=Choose%20Jira%20or%20Linear");
  if (mode !== "dry_run" && mode !== "import") redirect("/settings/administration/import-export?error=Unknown%20import%20mode");
  const file = formData.get("file");
  let text = String(formData.get("text") ?? "");
  let fileName = "";
  if (file instanceof File && file.size > 0) {
    if (file.size > 2_000_000) redirect("/settings/administration/import-export?error=Import%20file%20is%20larger%20than%202MB");
    text = await file.text();
    fileName = file.name;
  }
  const credential = String(formData.get("credential") ?? "").trim();
  let id = "";
  let error = "";
  try {
    const job = await runImport({
      source: source as ImportSource,
      mode: mode as ImportMode,
      fileText: text,
      fileName,
      includeSprints: formData.get("includeSprints") === "on",
      actorId: admin.id,
      credentialsProvided: credential.length > 0,
    });
    id = job.id;
    await audit(job.status === "failed" ? "import.failed" : mode === "dry_run" ? "import.previewed" : "import.completed", "import_job", job.id, {
      source,
      mode,
      status: job.status,
    });
  } catch (caught) {
    error = messageOf(caught);
  }
  if (id) redirect(`/settings/administration/import-export?job=${id}`);
  redirect(`/settings/administration/import-export?error=${encodeURIComponent(error || "Import failed")}`);
}
