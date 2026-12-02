/** Allow integration sync failures to be logged on notification_deliveries. */
export const migration0021 = `
ALTER TABLE notification_deliveries DROP CONSTRAINT IF EXISTS notification_deliveries_channel_check;
ALTER TABLE notification_deliveries ADD CONSTRAINT notification_deliveries_channel_check
  CHECK (channel IN ('in_app', 'email', 'slack', 'discord', 'airtable'));
`;
