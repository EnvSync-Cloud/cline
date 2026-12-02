import { decryptSecret, encryptSecret } from "@cline/helpers";
import { sql } from "drizzle-orm";
import { asRows, getDb } from "../client.js";

export type OtelSettings = { baseUrl: string; authorization: string | null };

export async function readOtelSettings(): Promise<OtelSettings | null> {
  const rows = asRows<{ otel_base_url: string | null; otel_auth_enc: string | null }>(await getDb().execute(sql`
    SELECT otel_base_url, otel_auth_enc FROM workspace_settings WHERE id = 1
  `));
  const baseUrl = rows[0]?.otel_base_url?.trim() ?? "";
  if (!baseUrl) return null;
  let authorization: string | null = null;
  if (rows[0]?.otel_auth_enc) {
    try {
      authorization = decryptSecret(rows[0].otel_auth_enc);
    } catch {
      authorization = null;
    }
  }
  return { baseUrl, authorization };
}

export async function writeOtelSettings(input: { baseUrl: string; authorization?: string | null; keepAuthorization: boolean }): Promise<void> {
  const baseUrl = input.baseUrl.trim();
  const authEnc = input.keepAuthorization ? null : input.authorization?.trim() ? encryptSecret(input.authorization.trim()) : null;
  if (input.keepAuthorization) {
    await getDb().execute(sql`
      INSERT INTO workspace_settings (id, name, otel_base_url)
      VALUES (1, 'Cline', ${baseUrl})
      ON CONFLICT (id) DO UPDATE SET otel_base_url = EXCLUDED.otel_base_url, updated_at = now()
    `);
    return;
  }
  await getDb().execute(sql`
    INSERT INTO workspace_settings (id, name, otel_base_url, otel_auth_enc)
    VALUES (1, 'Cline', ${baseUrl}, ${authEnc})
    ON CONFLICT (id) DO UPDATE SET otel_base_url = EXCLUDED.otel_base_url, otel_auth_enc = EXCLUDED.otel_auth_enc, updated_at = now()
  `);
}

export async function clearOtelSettings(): Promise<void> {
  await getDb().execute(sql`
    UPDATE workspace_settings SET otel_base_url = NULL, otel_auth_enc = NULL, updated_at = now() WHERE id = 1
  `);
}
