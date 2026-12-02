import type { ImportMode, ImportSource } from "@cline/config";
import { createImportJob, failImportJob, finishImportJob, getImportJob, type ImportJobRecord } from "@cline/db";
import { countNormalized, safeImportError, type ImportStats } from "@cline/helpers";
import type { NormalizedImport } from "@cline/helpers";
import { applyImport, matchImportUsers } from "./apply.js";
import { fetchJiraCloud } from "./jira-live.js";
import { parseJiraExport } from "./jira.js";
import { fetchLinearWorkspace } from "./linear-live.js";
import { parseLinearExport } from "./linear.js";
import type { Importer, ImportRequest, ImportRunInput } from "./types.js";

export type { Importer, ImportRequest } from "./types.js";
export { parseJiraExport } from "./jira.js";
export { parseLinearExport } from "./linear.js";
export { adfToMarkdown } from "./adf-to-markdown.js";

const MAX_BYTES = 2_000_000;
const MAX_ISSUES = 5000;

function parseFile(source: ImportSource, text: string) {
  return source === "jira" ? parseJiraExport(text) : parseLinearExport(text);
}

function liveReady(input: ImportRunInput): boolean {
  if (input.source === "jira") return Boolean(input.jira?.siteUrl?.trim() && input.jira.email?.trim() && input.jira.apiToken?.trim());
  return Boolean(input.linear?.apiKey?.trim());
}

async function loadDocument(input: ImportRunInput): Promise<NormalizedImport> {
  const fileText = input.fileText ?? "";
  if (fileText.trim()) {
    const doc = parseFile(input.source, fileText);
    if (liveReady(input) || input.credentialsProvided) {
      doc.warnings.push({ code: "credentials", message: "A file was provided, so live credentials were not used." });
    }
    return doc;
  }
  if (input.source === "jira" && input.jira && liveReady(input)) {
    return parseJiraExport(JSON.stringify(await fetchJiraCloud(input.jira)));
  }
  if (input.source === "linear" && input.linear?.apiKey.trim()) {
    return parseLinearExport(JSON.stringify(await fetchLinearWorkspace(input.linear)));
  }
  const doc = parseFile(input.source, fileText);
  if (input.credentialsProvided) doc.warnings.push({ code: "credentials", message: "Live credentials were incomplete, so nothing was fetched." });
  return doc;
}

export async function runImport(input: ImportRunInput): Promise<ImportJobRecord> {
  const fileText = input.fileText ?? "";
  const bytes = Buffer.byteLength(fileText);
  const live = liveReady(input);
  const id = await createImportJob({
    source: input.source,
    mode: input.mode,
    createdBy: input.actorId,
    options: {
      fileName: input.fileName ?? "",
      bytes,
      live: live && !fileText.trim(),
      filePreferred: (live || Boolean(input.credentialsProvided)) && Boolean(fileText.trim()),
    },
  });
  try {
    if (bytes > MAX_BYTES) throw new Error("Import file is larger than 2MB.");
    const doc = await loadDocument(input);
    if (doc.issues.length > MAX_ISSUES) throw new Error(`Import is capped at ${MAX_ISSUES} issues.`);
    const matched = await matchImportUsers(doc);
    const stats: ImportStats = {
      mode: input.mode,
      wrote: false,
      counts: countNormalized(doc),
      created: {},
      skipped: {},
      users: doc.users.map((user) => ({ email: user.email, name: user.name, matched: user.email ? matched.has(user.email) : false })),
      warnings: doc.warnings,
    };
    if (input.mode === "import") {
      await applyImport({ source: input.source, doc, actorId: input.actorId, matched, stats });
      stats.wrote = true;
    }
    await finishImportJob(id, stats);
  } catch (error) {
    await failImportJob(id, safeImportError(error));
  }
  const job = await getImportJob(id);
  if (!job) throw new Error("Import job disappeared.");
  return job;
}

function importer(source: ImportSource): Importer {
  return {
    source,
    preview(input: ImportRequest) {
      return runMode(source, "dry_run", input);
    },
    run(input: ImportRequest) {
      return runMode(source, "import", input);
    },
  };
}

async function runMode(source: ImportSource, mode: ImportMode, input: ImportRequest): Promise<ImportStats> {
  const job = await runImport({ ...input, source, mode });
  if (job.status === "failed") throw new Error(job.error || "Import failed");
  return job.stats as ImportStats;
}

export const jiraImporter = importer("jira");
export const linearImporter = importer("linear");
