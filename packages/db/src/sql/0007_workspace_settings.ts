export const migration0007 = `
ALTER TYPE media_owner_type ADD VALUE IF NOT EXISTS 'workspace';

CREATE TABLE IF NOT EXISTS workspace_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  name text NOT NULL DEFAULT 'Cline',
  logo_media_id uuid REFERENCES media_objects(id) ON DELETE SET NULL,
  logo_key text,
  timezone text NOT NULL DEFAULT 'UTC',
  fiscal_year_start_month smallint NOT NULL DEFAULT 1 CHECK (fiscal_year_start_month BETWEEN 1 AND 12),
  allowed_email_domains text[] NOT NULL DEFAULT '{}',
  domain_policy text NOT NULL DEFAULT 'restrict_invites' CHECK (domain_policy IN ('restrict_invites', 'off')),
  approved_events text[] NOT NULL DEFAULT '{}',
  announcement_channel_enabled boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO workspace_settings (id, name)
VALUES (1, 'Cline')
ON CONFLICT (id) DO NOTHING;
`;
