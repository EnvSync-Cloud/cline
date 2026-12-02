import { startExportAction, startImportAction } from "@/lib/actions/usage";
import { ImportJobPoller } from "@/components/settings/import-job-poller";
import { SettingsPage, SettingsSection, SettingsSelect, settingsButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "@/components/settings/settings-card";
import { getExportJob, getImportJob, listExportJobs, listImportJobs } from "@cline/db";
import Link from "next/link";

export const dynamic = "force-dynamic";

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function ImportExportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const exportId = one(params.export);
  const jobId = one(params.job);
  const [exports, imports, selectedExport, selectedImport] = await Promise.all([
    listExportJobs(10),
    listImportJobs(10),
    exportId ? getExportJob(exportId) : Promise.resolve(null),
    jobId ? getImportJob(jobId) : Promise.resolve(null),
  ]);
  const stats = selectedImport?.stats ?? {};
  const warnings = Array.isArray(stats.warnings) ? stats.warnings : [];

  return (
    <SettingsPage className="max-w-[920px]" title="Import & export" description="Download the workspace as JSON, or import Jira Cloud or Linear from a file or a one-time live fetch.">
      {one(params.error) ? <p className="text-[13px] text-red-300">{one(params.error)}</p> : null}
      <SettingsSection title="Export" description="Secrets, token hashes, and encrypted columns are left out unless you opt in. The export payload itself is never nested.">
        <form action={startExportAction} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <label className="flex items-center gap-2 text-[13px] text-foreground">
            <input type="checkbox" name="includeSecrets" />
            Include secrets
          </label>
          <button className={settingsPrimaryButtonClass} type="submit">Export workspace (JSON)</button>
        </form>
        {selectedExport ? (
          <p className="px-4 py-2 text-[13px] text-muted-foreground">
            {selectedExport.status} · {selectedExport.storage} · {Object.keys(selectedExport.tables).length} tables
            {selectedExport.status === "ready" ? <> · <Link className="text-[#8b93e8]" href={`/api/export/${selectedExport.id}/download`}>Download</Link></> : null}
            {selectedExport.error ? ` · ${selectedExport.error}` : null}
          </p>
        ) : null}
        {exports.map((job) => (
          <p key={job.id} className="flex items-center justify-between px-4 py-2 text-[13px]">
            <span className="text-muted-foreground">{job.createdAt.slice(0, 16).replace("T", " ")} · {job.status}</span>
            {job.status === "ready" ? <Link className="text-[#8b93e8]" href={`/api/export/${job.id}/download`}>Download</Link> : <span>{job.error || job.status}</span>}
          </p>
        ))}
      </SettingsSection>
      <SettingsSection title="Import" description="Upload a JSON or CSV export, or fetch Jira Cloud and Linear for this run only. Credentials are not stored. A file wins over live fetch. Preview writes only the job row.">
        <form action={startImportAction} className="flex flex-col gap-3 px-4 py-3">
          <SettingsSelect name="source" defaultValue="jira" aria-label="Import source">
            <option value="jira">Jira</option>
            <option value="linear">Linear</option>
          </SettingsSelect>
          <input className={settingsInputClass} type="file" name="file" accept="application/json,text/csv,.json,.csv" />
          <textarea className={`${settingsInputClass} h-28 py-2`} name="text" placeholder="Or paste JSON or CSV" />
          <input className={settingsInputClass} name="siteUrl" type="url" placeholder="Jira site URL, such as https://acme.atlassian.net" autoComplete="off" />
          <input className={settingsInputClass} name="email" type="email" placeholder="Jira account email" autoComplete="off" />
          <input className={settingsInputClass} name="credential" type="password" placeholder="Jira API token or Linear API key" autoComplete="off" />
          <p className="text-[12px] text-muted-foreground">Live credentials are used once and never written to the job. Jira sprints are matched to cycles by name on the imported team.</p>
          <div className="flex gap-2">
            <button className={settingsButtonClass} type="submit" name="mode" value="dry_run">Preview</button>
            <button className={settingsPrimaryButtonClass} type="submit" name="mode" value="import">Import</button>
          </div>
        </form>
        {selectedImport ? (
          <div className="px-4 py-3 text-[13px]">
            <ImportJobPoller id={selectedImport.id} status={selectedImport.status} />
            <p>{selectedImport.source} · {selectedImport.mode} · {selectedImport.status}</p>
            {selectedImport.error ? <p className="mt-1 text-red-300">{selectedImport.error}</p> : null}
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-[12px] text-muted-foreground">{JSON.stringify({ counts: stats.counts, created: stats.created, skipped: stats.skipped, users: stats.users, wrote: stats.wrote }, null, 2)}</pre>
            {warnings.length > 0 ? <p className="mt-2 text-muted-foreground">{warnings.length} warning{warnings.length === 1 ? "" : "s"}</p> : null}
          </div>
        ) : null}
        {imports.map((job) => (
          <p key={job.id} className="px-4 py-2 text-[13px] text-muted-foreground">
            <Link className="text-[#8b93e8]" href={`/settings/administration/import-export?job=${job.id}`}>{job.source}</Link>
            {" · "}{job.mode} · {job.status}
          </p>
        ))}
      </SettingsSection>
    </SettingsPage>
  );
}
