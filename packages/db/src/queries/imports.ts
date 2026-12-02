import type { ImportMode, ImportSource } from "@cline/config";
import { sql } from "drizzle-orm";
import { asRows, getDb } from "../client.js";

export type ImportJobRecord = {
  id: string;
  source: ImportSource;
  status: string;
  mode: ImportMode;
  options: Record<string, unknown>;
  stats: Record<string, unknown>;
  error: string | null;
  createdBy: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
};

function iso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function objectOf(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function record(row: Record<string, unknown>): ImportJobRecord {
  return {
    id: String(row.id),
    source: String(row.source) as ImportSource,
    status: String(row.status),
    mode: String(row.mode) as ImportMode,
    options: objectOf(row.options),
    stats: objectOf(row.stats),
    error: row.error ? String(row.error) : null,
    createdBy: row.created_by ? String(row.created_by) : null,
    startedAt: iso(row.started_at),
    finishedAt: iso(row.finished_at),
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
  };
}

export async function createImportJob(input: {
  source: ImportSource;
  mode: ImportMode;
  options: Record<string, unknown>;
  createdBy: string;
}): Promise<string> {
  const rows = asRows<{ id: string }>(await getDb().execute(sql`
    INSERT INTO import_jobs (source, status, mode, options, created_by, started_at)
    VALUES (${input.source}, 'running', ${input.mode}, ${JSON.stringify(input.options)}::jsonb, ${input.createdBy}::uuid, now())
    RETURNING id
  `));
  const id = rows[0]?.id;
  if (!id) throw new Error("Failed to start the import");
  return id;
}

export async function finishImportJob(id: string, stats: Record<string, unknown>): Promise<void> {
  await getDb().execute(sql`
    UPDATE import_jobs
    SET status = 'ready', stats = ${JSON.stringify(stats)}::jsonb, finished_at = now(), error = NULL
    WHERE id = ${id}::uuid
  `);
}

export async function failImportJob(id: string, error: string): Promise<void> {
  await getDb().execute(sql`
    UPDATE import_jobs SET status = 'failed', error = ${error.slice(0, 500)}, finished_at = now() WHERE id = ${id}::uuid
  `);
}

export async function getImportJob(id: string): Promise<ImportJobRecord | null> {
  const rows = asRows<Record<string, unknown>>(await getDb().execute(sql`SELECT * FROM import_jobs WHERE id = ${id}::uuid`));
  return rows[0] ? record(rows[0]) : null;
}

export async function listImportJobs(limit = 20): Promise<ImportJobRecord[]> {
  const rows = asRows<Record<string, unknown>>(await getDb().execute(sql`
    SELECT * FROM import_jobs ORDER BY created_at DESC LIMIT ${Math.min(Math.max(limit, 1), 100)}
  `));
  return rows.map(record);
}

export async function lookupImport(source: string, sourceType: string, sourceId: string): Promise<string | null> {
  const rows = asRows<{ cline_id: string }>(await getDb().execute(sql`
    SELECT cline_id FROM import_id_map
    WHERE source = ${source} AND source_type = ${sourceType} AND source_id = ${sourceId}
  `));
  return rows[0]?.cline_id ?? null;
}

export async function rememberImport(source: string, sourceType: string, sourceId: string, clineTable: string, clineId: string): Promise<void> {
  await getDb().execute(sql`
    INSERT INTO import_id_map (source, source_type, source_id, cline_table, cline_id)
    VALUES (${source}, ${sourceType}, ${sourceId}, ${clineTable}, ${clineId}::uuid)
    ON CONFLICT (source, source_type, source_id) DO UPDATE SET cline_table = EXCLUDED.cline_table, cline_id = EXCLUDED.cline_id
  `);
}
