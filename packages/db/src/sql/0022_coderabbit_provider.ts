/** Widen the integration provider check to include CodeRabbit. */
export const migration0022 = `
ALTER TABLE integration_connections DROP CONSTRAINT IF EXISTS integration_connections_provider_check;
ALTER TABLE integration_connections ADD CONSTRAINT integration_connections_provider_check
  CHECK (provider IN (
    'github', 'slack', 'discord', 'google_calendar',
    'notion', 'figma', 'gitlab', 'google_sheets', 'sentry', 'dash0', 'warp', 'cursor_mcp',
    'datadog', 'incident_io', 'sumo_logic', 'betterstack', 'posthog', 'jam', 'loom',
    'zendesk', 'triggerdev', 'airtable', 'vanta', 'drata', 'coderabbit'
  ));
`;
