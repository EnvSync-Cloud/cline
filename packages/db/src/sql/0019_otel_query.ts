/** OpenTelemetry query backend settings on the singleton workspace row. Auth header stays encrypted. */
export const migration0019 = `
ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS otel_base_url text;
ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS otel_auth_enc text;
`;
