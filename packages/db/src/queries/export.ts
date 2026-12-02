import { omitExportColumn, workspaceExportEnvelope, type WorkspaceExportDocument } from "@cline/helpers";
import { sql } from "drizzle-orm";
import { asRows, getDb } from "../client.js";
import { flushUsageBuffer, snapshotStorage } from "./usage.js";

const IDENT = /^[a-z_][a-z0-9_]*$/;
const PAGE = 1000;
const CAP = 100_000;

export type ExportJobSummary = {
  id: string;
  requestedBy: string | null;
  status: string;
  objectKey: string | null;
  sizeBytes: number | null;
  tables: Record<string, number>;
  includeSecrets: boolean;
  storage: string;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
  createdAt: string;
};

export type ExportDownload = ExportJobSummary & { payload: string | null };

function quoteIdent(name: string): string {
  if (!IDENT.test(name)) throw new Error(`Refusing to export ${name}`);
  return `"${name}"`;
}

function iso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function asCounts(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const counts: Record<string, number> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    const n = Number(item);
    if (Number.isFinite(n)) counts[key] = n;
  }
  return counts;
}

function serializeValue(value: unknown, udt: string): unknown {
  if (value == null) return null;
  if (udt === "bytea" || Buffer.isBuffer(value)) {
    const buffer = Buffer.isBuffer(value) ? value : Buffer.from(String(value).replace(/^\\x/, ""), "hex");
    return { $bytea: buffer.toString("base64") };
  }
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return Number.isSafeInteger(Number(value)) ? Number(value) : value.toString();
  if (typeof value === "string" && (udt === "int8" || udt === "numeric") && /^-?\d+$/.test(value)) {
    const n = Number(value);
    return Number.isSafeInteger(n) ? n : value;
  }
  return value;
}

export async function streamTable(name: string, includeSecrets = false): Promise<Record<string, unknown>[]> {
  const table = quoteIdent(name);
  const countRows = asRows<{ n: unknown }>(await getDb().execute(sql`SELECT count(*)::bigint AS n FROM ${sql.raw(table)}`));
  const count = Number(countRows[0]?.n ?? 0);
  if (!Number.isFinite(count)) throw new Error(`Could not count ${name}`);
  if (count > CAP) throw new Error(`Table ${name} has ${count} rows, over the export cap of ${CAP}.`);
  const columns = asRows<{ column_name: string; udt_name: string }>(await getDb().execute(sql`
    SELECT column_name, udt_name
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = ${name}
    ORDER BY ordinal_position
  `));
  const selected = columns.filter((column) => !omitExportColumn(name, column.column_name, includeSecrets));
  const selectSql = selected.length > 0 ? selected.map((column) => quoteIdent(column.column_name)).join(", ") : "1 AS present";
  const udt = new Map(selected.map((column) => [column.column_name, column.udt_name]));
  const out: Record<string, unknown>[] = [];
  for (let offset = 0; offset < count; offset += PAGE) {
    const rows = asRows<Record<string, unknown>>(await getDb().execute(sql`
      SELECT ${sql.raw(selectSql)} FROM ${sql.raw(table)}
      ORDER BY ctid
      LIMIT ${PAGE} OFFSET ${offset}
    `));
    for (const row of rows) {
      if (selected.length === 0) {
        out.push({});
        continue;
      }
      const clean: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(row)) {
        if (!udt.has(key)) continue;
        clean[key] = serializeValue(value, udt.get(key) ?? "");
      }
      out.push(clean);
    }
  }
  if (out.length !== count) throw new Error(`Export row count drifted for ${name}`);
  return out;
}

export async function buildWorkspaceExport(input: { includeSecrets?: boolean } = {}): Promise<WorkspaceExportDocument> {
  await flushUsageBuffer().catch(() => 0);
  await snapshotStorage().catch(() => undefined);
  const includeSecrets = input.includeSecrets === true;
  const names = asRows<{ table_name: string }>(await getDb().execute(sql`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `));
  const tables: Record<string, Record<string, unknown>[]> = {};
  const counts: Record<string, number> = {};
  for (const row of names) {
    const streamed = await streamTable(row.table_name, includeSecrets);
    tables[row.table_name] = streamed;
    counts[row.table_name] = streamed.length;
  }
  const migrations = asRows<{ id: string }>(await getDb().execute(sql`SELECT id FROM schema_migrations ORDER BY id`)).map((row) => row.id);
  return workspaceExportEnvelope({ exportedAt: new Date().toISOString(), migrations, includeSecrets, counts, tables });
}

function summary(row: Record<string, unknown>): ExportJobSummary {
  return {
    id: String(row.id),
    requestedBy: row.requested_by ? String(row.requested_by) : null,
    status: String(row.status),
    objectKey: row.object_key ? String(row.object_key) : null,
    sizeBytes: row.size_bytes == null ? null : Number(row.size_bytes),
    tables: asCounts(row.tables),
    includeSecrets: Boolean(row.include_secrets),
    storage: String(row.storage ?? "database"),
    startedAt: iso(row.started_at),
    finishedAt: iso(row.finished_at),
    error: row.error ? String(row.error) : null,
    createdAt: iso(row.created_at) ?? new Date().toISOString(),
  };
}

export async function createExportJob(requestedBy: string, includeSecrets: boolean): Promise<string> {
  const rows = asRows<{ id: string }>(await getDb().execute(sql`
    INSERT INTO export_jobs (requested_by, status, include_secrets, started_at)
    VALUES (${requestedBy}::uuid, 'running', ${includeSecrets}, now())
    RETURNING id
  `));
  const id = rows[0]?.id;
  if (!id) throw new Error("Failed to start the export");
  return id;
}

export async function completeExportJob(input: {
  id: string;
  objectKey: string | null;
  sizeBytes: number;
  tables: Record<string, number>;
  storage: "r2" | "database";
  payload: string | null;
}): Promise<void> {
  await getDb().execute(sql`
    UPDATE export_jobs
    SET status = 'ready', object_key = ${input.objectKey}, size_bytes = ${input.sizeBytes},
        tables = ${JSON.stringify(input.tables)}::jsonb, storage = ${input.storage},
        payload = ${input.payload}, finished_at = now(), error = NULL
    WHERE id = ${input.id}::uuid
  `);
}

export async function failExportJob(id: string, error: string): Promise<void> {
  await getDb().execute(sql`
    UPDATE export_jobs SET status = 'failed', error = ${error.slice(0, 500)}, finished_at = now() WHERE id = ${id}::uuid
  `);
}

export async function getExportJob(id: string): Promise<ExportJobSummary | null> {
  const rows = asRows<Record<string, unknown>>(await getDb().execute(sql`
    SELECT id, requested_by, status, object_key, size_bytes, tables, include_secrets, storage, started_at, finished_at, error, created_at
    FROM export_jobs WHERE id = ${id}::uuid
  `));
  return rows[0] ? summary(rows[0]) : null;
}

export async function getExportDownload(id: string): Promise<ExportDownload | null> {
  const rows = asRows<Record<string, unknown>>(await getDb().execute(sql`
    SELECT id, requested_by, status, object_key, size_bytes, tables, include_secrets, storage, payload, started_at, finished_at, error, created_at
    FROM export_jobs WHERE id = ${id}::uuid
  `));
  if (!rows[0]) return null;
  return { ...summary(rows[0]), payload: rows[0].payload == null ? null : String(rows[0].payload) };
}

export async function listExportJobs(limit = 20): Promise<ExportJobSummary[]> {
  const rows = asRows<Record<string, unknown>>(await getDb().execute(sql`
    SELECT id, requested_by, status, object_key, size_bytes, tables, include_secrets, storage, started_at, finished_at, error, created_at
    FROM export_jobs
    ORDER BY created_at DESC
    LIMIT ${Math.min(Math.max(limit, 1), 100)}
  `));
  return rows.map(summary);
}
