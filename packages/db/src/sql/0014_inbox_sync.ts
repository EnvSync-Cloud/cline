export const migration0014 = `
CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL,
  issue_id uuid REFERENCES issues(id) ON DELETE CASCADE,
  project_id uuid REFERENCES projects(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  event_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_priority boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  done_at timestamptz,
  snoozed_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (
  type IN (
    'mention', 'assignment', 'status_change', 'comment', 'project_update', 'announcement',
    'due_date', 'pr_review', 'branch_linked', 'pr_linked', 'team_update', 'webhook_event'
  )
);
CREATE INDEX IF NOT EXISTS notifications_inbox_idx ON notifications (user_id, done_at, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS notifications_user_event_idx ON notifications (user_id, event_id) WHERE event_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS inbox_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  event_type text NOT NULL DEFAULT '',
  delivery_id text,
  repo_id uuid,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  issue_id uuid REFERENCES issues(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE inbox_events DROP CONSTRAINT IF EXISTS inbox_events_source_check;
ALTER TABLE inbox_events ADD CONSTRAINT inbox_events_source_check CHECK (source IN ('github', 'betterstack', 'system'));
CREATE UNIQUE INDEX IF NOT EXISTS inbox_events_delivery_idx ON inbox_events (source, delivery_id) WHERE delivery_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS inbox_events_created_idx ON inbox_events (created_at DESC);

CREATE TABLE IF NOT EXISTS announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL,
  team_id uuid REFERENCES teams(id) ON DELETE CASCADE,
  project_id uuid REFERENCES projects(id) ON DELETE CASCADE,
  title text NOT NULL,
  body_md text NOT NULL DEFAULT '',
  author_id uuid REFERENCES users(id) ON DELETE SET NULL,
  pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE announcements DROP CONSTRAINT IF EXISTS announcements_scope_check;
ALTER TABLE announcements ADD CONSTRAINT announcements_scope_check CHECK (scope IN ('workspace', 'team', 'project'));
CREATE INDEX IF NOT EXISTS announcements_scope_idx ON announcements (scope, created_at DESC);

CREATE TABLE IF NOT EXISTS announcement_reads (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  announcement_id uuid NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, announcement_id)
);

CREATE TABLE IF NOT EXISTS integration_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  scope text NOT NULL DEFAULT 'workspace',
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  external_account_id text,
  external_login text,
  access_enc text,
  refresh_enc text,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'connected',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE integration_connections DROP CONSTRAINT IF EXISTS integration_connections_provider_check;
ALTER TABLE integration_connections ADD CONSTRAINT integration_connections_provider_check
  CHECK (provider IN ('github', 'slack', 'discord', 'google_calendar'));
ALTER TABLE integration_connections DROP CONSTRAINT IF EXISTS integration_connections_scope_check;
ALTER TABLE integration_connections ADD CONSTRAINT integration_connections_scope_check CHECK (scope IN ('workspace', 'user'));
CREATE INDEX IF NOT EXISTS integration_connections_provider_idx ON integration_connections (provider, scope);

CREATE TABLE IF NOT EXISTS repos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'github',
  full_name text NOT NULL UNIQUE,
  default_branch text NOT NULL DEFAULT 'main',
  connection_id uuid REFERENCES integration_connections(id) ON DELETE SET NULL,
  team_id uuid REFERENCES teams(id) ON DELETE SET NULL,
  board_id uuid REFERENCES boards(id) ON DELETE SET NULL,
  project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  sync_enabled boolean NOT NULL DEFAULT false,
  sync_direction text NOT NULL DEFAULT 'inbound',
  webhook_secret_enc text,
  last_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE repos DROP CONSTRAINT IF EXISTS repos_sync_direction_check;
ALTER TABLE repos ADD CONSTRAINT repos_sync_direction_check CHECK (sync_direction IN ('inbound', 'bidirectional'));
CREATE INDEX IF NOT EXISTS repos_team_idx ON repos (team_id);

CREATE TABLE IF NOT EXISTS external_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  repo_id uuid NOT NULL REFERENCES repos(id) ON DELETE CASCADE,
  kind text NOT NULL,
  external_id text NOT NULL,
  url text,
  title text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT 'open',
  author_login text,
  reviewer_logins text[] NOT NULL DEFAULT '{}',
  last_synced_at timestamptz,
  comment_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE external_links DROP CONSTRAINT IF EXISTS external_links_kind_check;
ALTER TABLE external_links ADD CONSTRAINT external_links_kind_check CHECK (kind IN ('branch', 'pr', 'issue'));
ALTER TABLE external_links DROP CONSTRAINT IF EXISTS external_links_state_check;
ALTER TABLE external_links ADD CONSTRAINT external_links_state_check CHECK (state IN ('open', 'merged', 'closed', 'draft'));
CREATE UNIQUE INDEX IF NOT EXISTS external_links_identity_idx ON external_links (repo_id, kind, external_id, issue_id);
CREATE INDEX IF NOT EXISTS external_links_issue_idx ON external_links (issue_id);

CREATE TABLE IF NOT EXISTS project_webhooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES projects(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'discord',
  url_enc text NOT NULL,
  events text[] NOT NULL DEFAULT ARRAY['project.status_changed', 'project.update_created']::text[],
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE project_webhooks DROP CONSTRAINT IF EXISTS project_webhooks_kind_check;
ALTER TABLE project_webhooks ADD CONSTRAINT project_webhooks_kind_check CHECK (kind = 'discord');
CREATE INDEX IF NOT EXISTS project_webhooks_project_idx ON project_webhooks (project_id);

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid REFERENCES notifications(id) ON DELETE CASCADE,
  channel text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  error text,
  attempted_at timestamptz
);

ALTER TABLE notification_deliveries DROP CONSTRAINT IF EXISTS notification_deliveries_channel_check;
ALTER TABLE notification_deliveries ADD CONSTRAINT notification_deliveries_channel_check CHECK (channel IN ('in_app', 'email', 'slack', 'discord'));
ALTER TABLE notification_deliveries DROP CONSTRAINT IF EXISTS notification_deliveries_status_check;
ALTER TABLE notification_deliveries ADD CONSTRAINT notification_deliveries_status_check
  CHECK (status IN ('pending', 'sent', 'failed', 'skipped', 'deferred', 'digest'));
CREATE UNIQUE INDEX IF NOT EXISTS notification_deliveries_once_idx ON notification_deliveries (notification_id, channel) WHERE notification_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS notification_deliveries_status_idx ON notification_deliveries (status, attempted_at);

ALTER TABLE users ADD COLUMN IF NOT EXISTS github_login text;
CREATE INDEX IF NOT EXISTS users_github_login_idx ON users (lower(github_login));

ALTER TABLE releases ADD COLUMN IF NOT EXISTS tag_pushed_at timestamptz;

ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS branch_auto_link boolean NOT NULL DEFAULT true;
ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS repo_sync_enabled boolean NOT NULL DEFAULT true;

DO $$ BEGIN
  ALTER TABLE inbox_events
    ADD CONSTRAINT inbox_events_repo_id_fkey FOREIGN KEY (repo_id) REFERENCES repos(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE releases
    ADD CONSTRAINT releases_repo_id_fkey FOREIGN KEY (repo_id) REFERENCES repos(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
`;
