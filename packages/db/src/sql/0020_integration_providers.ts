/** Widen integration provider, inbox source, and external-link kind checks. */
export const migration0020 = `
ALTER TABLE integration_connections DROP CONSTRAINT IF EXISTS integration_connections_provider_check;
ALTER TABLE integration_connections ADD CONSTRAINT integration_connections_provider_check
  CHECK (provider IN (
    'github', 'slack', 'discord', 'google_calendar',
    'notion', 'figma', 'gitlab', 'google_sheets', 'sentry', 'dash0', 'warp', 'cursor_mcp',
    'datadog', 'incident_io', 'sumo_logic', 'betterstack', 'posthog', 'jam', 'loom',
    'zendesk', 'triggerdev', 'airtable', 'vanta', 'drata'
  ));

ALTER TABLE inbox_events DROP CONSTRAINT IF EXISTS inbox_events_source_check;
ALTER TABLE inbox_events ADD CONSTRAINT inbox_events_source_check
  CHECK (source IN (
    'github', 'betterstack', 'system',
    'gitlab', 'sentry', 'dash0', 'datadog', 'incident_io', 'sumo_logic',
    'jam', 'zendesk', 'triggerdev', 'vanta', 'drata', 'figma', 'notion', 'airtable'
  ));

ALTER TABLE external_links DROP CONSTRAINT IF EXISTS external_links_kind_check;
ALTER TABLE external_links ADD CONSTRAINT external_links_kind_check
  CHECK (kind IN ('branch', 'pr', 'issue', 'incident', 'alert', 'ticket', 'error'));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM integration_connections
    WHERE scope = 'workspace'
    GROUP BY provider
    HAVING count(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS integration_connections_workspace_provider_uidx
      ON integration_connections (provider)
      WHERE scope = 'workspace';
  END IF;
END $$;
`;
