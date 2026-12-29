import { flagEnabled } from "@cline/config";
import postgres from "postgres";
import { migration0001 } from "./sql/0001_init.js";
import { migration0002 } from "./sql/0002_search.js";
import { migration0003 } from "./sql/0003_workspace.js";
import { migration0004 } from "./sql/0004_icons.js";
import { migration0005 } from "./sql/0005_priority.js";
import { migration0006 } from "./sql/0006_issue_comments.js";
import { migration0007 } from "./sql/0007_workspace_settings.js";
import { migration0008 } from "./sql/0008_members_teams.js";
import { migration0009 } from "./sql/0009_preferences.js";
import { migration0010 } from "./sql/0010_issue_core.js";
import { migration0011 } from "./sql/0011_labels_templates.js";
import { migration0012 } from "./sql/0012_projects_initiatives_views.js";
import { migration0013 } from "./sql/0013_workflows_cycles.js";
import { migration0014 } from "./sql/0014_inbox_sync.js";
import { migration0015 } from "./sql/0015_security_connectors.js";
import { migration0016 } from "./sql/0016_api_oauth_agents.js";
import { migration0017 } from "./sql/0017_usage_export_import.js";
import { migration0018 } from "./sql/0018_remove_sprints.js";
import { migration0019 } from "./sql/0019_otel_query.js";
import { migration0020 } from "./sql/0020_integration_providers.js";
import { migration0021 } from "./sql/0021_delivery_channel_airtable.js";
import { migration0022 } from "./sql/0022_coderabbit_provider.js";
import { migration0023 } from "./sql/0023_cimd_public_clients.js";
import { migration0024 } from "./sql/0024_doc_properties.js";
import { migration0025 } from "./sql/0025_knowledge.js";
import { migration0026 } from "./sql/0026_relations.js";
import { migration0027 } from "./sql/0027_release_gate.js";
import { migration0028 } from "./sql/0028_release_ready.js";
import { migration0029 } from "./sql/0029_relation_duplicate.js";
import { migration0030 } from "./sql/0030_roadmap_planner.js";
import { migration0031 } from "./sql/0031_agent_threads.js";
import { migration0032 } from "./sql/0032_effective_doc_role.js";

const MIGRATIONS = [
  { id: "0001_init", sql: migration0001 },
  { id: "0002_search", sql: migration0002 },
  { id: "0003_workspace", sql: migration0003 },
  { id: "0004_icons", sql: migration0004 },
  { id: "0005_priority", sql: migration0005 },
  { id: "0006_issue_comments", sql: migration0006 },
  { id: "0007_workspace_settings", sql: migration0007 },
  { id: "0008_members_teams", sql: migration0008 },
  { id: "0009_preferences", sql: migration0009 },
  { id: "0010_issue_core", sql: migration0010 },
  { id: "0011_labels_templates", sql: migration0011 },
  { id: "0012_projects_initiatives_views", sql: migration0012 },
  { id: "0013_workflows_cycles", sql: migration0013 },
  { id: "0014_inbox_sync", sql: migration0014 },
  { id: "0015_security_connectors", sql: migration0015 },
  { id: "0016_api_oauth_agents", sql: migration0016 },
  { id: "0017_usage_export_import", sql: migration0017 },
  { id: "0018_remove_sprints", sql: migration0018 },
  { id: "0019_otel_query", sql: migration0019 },
  { id: "0020_integration_providers", sql: migration0020 },
  { id: "0021_delivery_channel_airtable", sql: migration0021 },
  { id: "0022_coderabbit_provider", sql: migration0022 },
  { id: "0023_cimd_public_clients", sql: migration0023 },
  { id: "0024_doc_properties", sql: migration0024 },
  { id: "0025_knowledge", sql: migration0025 },
  { id: "0026_relations", sql: migration0026 },
  { id: "0027_release_gate", sql: migration0027 },
  { id: "0028_release_ready", sql: migration0028 },
  { id: "0029_relation_duplicate", sql: migration0029 },
  { id: "0030_roadmap_planner", sql: migration0030 },
  { id: "0031_agent_threads", sql: migration0031 },
  { id: "0032_effective_doc_role", sql: migration0032 },
];

export function migrationIds(): string[] {
  return MIGRATIONS.map((migration) => migration.id);
}

/** True when this id is absent from schema_migrations. After pg_search fails, 0002_search is not retried in this process. */
export function migrationIsPending(id: string, appliedIds: readonly string[], options: { skipSearch?: boolean } = {}): boolean {
  if (options.skipSearch && id === "0002_search") return false;
  return !appliedIds.includes(id);
}

export function pendingMigrationIds(appliedIds: readonly string[], options: { skipSearch?: boolean } = {}): string[] {
  return MIGRATIONS.filter((migration) => migrationIsPending(migration.id, appliedIds, options)).map((migration) => migration.id);
}

let skippedSearch = false;

/** One in-flight or successful run per process. A failure clears this so a later call can retry. */
let inflight: Promise<void> | null = null;

/** True only when RUN_MIGRATIONS_ON_BOOT is 1, true, on, or yes. Unset stays off. */
export function bootMigrationsEnabled(env: { RUN_MIGRATIONS_ON_BOOT?: string | undefined } = process.env): boolean {
  return flagEnabled(env.RUN_MIGRATIONS_ON_BOOT);
}

/**
 * Apply pending SQL. Repeat calls in the same process share the first successful run.
 * The migrate CLI and seed scripts call this directly. web, sync, and mcp use migrateOnBoot().
 */
export function migrate(): Promise<void> {
  if (!inflight) {
    inflight = applyMigrations().catch((error: unknown) => {
      inflight = null;
      throw error;
    });
  }
  return inflight;
}

/** Process-start hook. No-ops unless RUN_MIGRATIONS_ON_BOOT is set. */
export function migrateOnBoot(): Promise<void> {
  if (!bootMigrationsEnabled()) return Promise.resolve();
  return migrate();
}

async function applyMigrations(): Promise<void> {
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  // No statement_timeout. Pooled queries use DB_STATEMENT_TIMEOUT_MS (default 30s).
  // A migration has to be allowed to run longer than a request.
  const sql = postgres(url, {
    max: 1,
    prepare: false,
    onnotice(notice) {
      // Expected on every run. CREATE TABLE IF NOT EXISTS still emits it when the table is there.
      if ((notice.message ?? "").includes('relation "schema_migrations" already exists, skipping')) return;
      console.log(notice);
    },
  });
  try {
    await sql`create table if not exists schema_migrations (
      id text primary key,
      applied_at timestamptz not null default now()
    )`;
    for (const migration of MIGRATIONS) {
      const existing = await sql`select id from schema_migrations where id = ${migration.id}`;
      if (!migrationIsPending(migration.id, existing.map((row) => String(row.id)), { skipSearch: skippedSearch })) continue;
      try {
        await sql.begin(async (tx) => {
          await tx.unsafe(migration.sql);
          await tx`insert into schema_migrations (id) values (${migration.id})`;
        });
      } catch (error) {
        if (migration.id !== "0002_search") throw error;
        skippedSearch = true;
        const message = error instanceof Error ? error.message : String(error);
        console.error(`[db] ParadeDB search migration skipped: ${message}`);
      }
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}
