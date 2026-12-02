export const migration0016 = `
CREATE TABLE IF NOT EXISTS oauth_apps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  logo_media_id uuid REFERENCES media_objects(id) ON DELETE SET NULL,
  developer text NOT NULL DEFAULT '',
  developer_url text NOT NULL DEFAULT '',
  client_id text NOT NULL UNIQUE,
  client_secret_hash text NOT NULL,
  redirect_uris text[] NOT NULL DEFAULT '{}',
  scopes text[] NOT NULL DEFAULT '{}',
  webhook_url text,
  webhook_secret_enc text,
  is_agent boolean NOT NULL DEFAULT false,
  agent_mcp_connector_id uuid REFERENCES mcp_connectors(id) ON DELETE SET NULL,
  enabled boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS oauth_authorizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid NOT NULL REFERENCES oauth_apps(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scopes text[] NOT NULL DEFAULT '{}',
  actor text NOT NULL DEFAULT 'user' CHECK (actor IN ('user', 'app')),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (app_id, user_id)
);
CREATE INDEX IF NOT EXISTS oauth_authorizations_user_idx ON oauth_authorizations (user_id);

CREATE TABLE IF NOT EXISTS oauth_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash text NOT NULL UNIQUE,
  app_id uuid NOT NULL REFERENCES oauth_apps(id) ON DELETE CASCADE,
  authorization_id uuid NOT NULL REFERENCES oauth_authorizations(id) ON DELETE CASCADE,
  redirect_uri text NOT NULL,
  scopes text[] NOT NULL DEFAULT '{}',
  code_challenge text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS oauth_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  authorization_id uuid NOT NULL REFERENCES oauth_authorizations(id) ON DELETE CASCADE,
  access_hash text NOT NULL UNIQUE,
  refresh_hash text NOT NULL UNIQUE,
  previous_refresh_hash text,
  scopes text[] NOT NULL DEFAULT '{}',
  expires_at timestamptz NOT NULL,
  refresh_expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS oauth_tokens_authorization_idx ON oauth_tokens (authorization_id);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid NOT NULL REFERENCES oauth_apps(id) ON DELETE CASCADE,
  event text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  response_code integer,
  last_error text,
  next_attempt_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS webhook_deliveries_due_idx ON webhook_deliveries (status, next_attempt_at);

ALTER TABLE issues ADD COLUMN IF NOT EXISTS delegate_app_id uuid REFERENCES oauth_apps(id) ON DELETE SET NULL;
ALTER TABLE issues ADD COLUMN IF NOT EXISTS delegated_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE issues ADD COLUMN IF NOT EXISTS delegated_at timestamptz;
CREATE INDEX IF NOT EXISTS issues_delegate_app_idx ON issues (delegate_app_id);

ALTER TABLE issue_comments ADD COLUMN IF NOT EXISTS author_app_id uuid REFERENCES oauth_apps(id) ON DELETE SET NULL;
ALTER TABLE issue_comments ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'comment';
CREATE INDEX IF NOT EXISTS issue_comments_author_app_idx ON issue_comments (author_app_id);

ALTER TABLE issue_activity ADD COLUMN IF NOT EXISTS actor_app_id uuid;

DO $$ BEGIN
  ALTER TABLE issue_comments ADD CONSTRAINT issue_comments_kind_check CHECK (kind IN ('comment', 'thought', 'question', 'response'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE issue_activity ADD CONSTRAINT issue_activity_actor_app_fk FOREIGN KEY (actor_app_id) REFERENCES oauth_apps(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
`;