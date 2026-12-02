export const EXPORT_FORMAT_VERSION = 1;

const SECRET_EXACT = new Set([
  "token_hash",
  "key_hash",
  "client_secret_hash",
  "access_hash",
  "refresh_hash",
  "previous_refresh_hash",
  "code_hash",
  "public_key",
  "challenge",
  "code_challenge",
]);

/** Credential material stays out of a workspace export unless an admin opts in. */
export function isSecretColumn(table: string, column: string): boolean {
  const name = column.toLowerCase();
  if (SECRET_EXACT.has(name)) return true;
  if (name.endsWith("_hash") || name.endsWith("_enc")) return true;
  if (name.includes("secret") || name.includes("password")) return true;
  if (table === "passkeys" && (name === "counter" || name === "public_key" || name === "credential_id")) return true;
  return false;
}

/** The stored export blob would nest a previous export, including any opted-in secrets. */
export function omitExportColumn(table: string, column: string, includeSecrets: boolean): boolean {
  if (table === "export_jobs" && column === "payload") return true;
  return !includeSecrets && isSecretColumn(table, column);
}

export type WorkspaceExportDocument = {
  meta: {
    version: number;
    exportedAt: string;
    migrations: string[];
    includeSecrets: boolean;
    counts: Record<string, number>;
  };
  tables: Record<string, Record<string, unknown>[]>;
};

export function workspaceExportEnvelope(input: {
  exportedAt: string;
  migrations: string[];
  includeSecrets: boolean;
  counts: Record<string, number>;
  tables: Record<string, Record<string, unknown>[]>;
}): WorkspaceExportDocument {
  return {
    meta: {
      version: EXPORT_FORMAT_VERSION,
      exportedAt: input.exportedAt,
      migrations: input.migrations,
      includeSecrets: input.includeSecrets,
      counts: input.counts,
    },
    tables: input.tables,
  };
}
