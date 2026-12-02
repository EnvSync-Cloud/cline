export const migration0017 = `
-- Workspace totals use user_id NULL. Postgres cannot put NULL in a primary key,
-- and UNIQUE NULLS NOT DISTINCT is not assumed. Surrogate id + two partial unique indexes.
CREATE TABLE IF NOT EXISTS usage_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  day date NOT NULL,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  metric text NOT NULL,
  value bigint NOT NULL DEFAULT 0,
  CONSTRAINT usage_daily_metric_check CHECK (metric IN (
    'storage_bytes', 'media_files', 'api_calls', 'issues_created', 'issues_updated',
    'comments_created', 'documents_created', 'doc_edits', 'projects_created',
    'mcp_calls', 'webhook_events', 'logins'
  ))
);
CREATE UNIQUE INDEX IF NOT EXISTS usage_daily_user_key ON usage_daily (day, user_id, metric) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS usage_daily_workspace_key ON usage_daily (day, metric) WHERE user_id IS NULL;
CREATE INDEX IF NOT EXISTS usage_daily_day_idx ON usage_daily (day);

CREATE TABLE IF NOT EXISTS usage_limits (
  metric text PRIMARY KEY,
  soft_limit bigint,
  hard_limit bigint,
  CONSTRAINT usage_limits_metric_check CHECK (metric IN (
    'storage_bytes', 'media_files', 'api_calls', 'issues_created', 'issues_updated',
    'comments_created', 'documents_created', 'doc_edits', 'projects_created',
    'mcp_calls', 'webhook_events', 'logins'
  ))
);

CREATE TABLE IF NOT EXISTS export_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'ready', 'failed')),
  object_key text,
  size_bytes bigint,
  tables jsonb NOT NULL DEFAULT '{}'::jsonb,
  include_secrets boolean NOT NULL DEFAULT false,
  payload text,
  storage text NOT NULL DEFAULT 'database' CHECK (storage IN ('r2', 'database')),
  started_at timestamptz,
  finished_at timestamptz,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS export_jobs_created_idx ON export_jobs (created_at DESC);

CREATE TABLE IF NOT EXISTS import_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL CHECK (source IN ('jira', 'linear')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'ready', 'failed')),
  mode text NOT NULL CHECK (mode IN ('dry_run', 'import')),
  options jsonb NOT NULL DEFAULT '{}'::jsonb,
  stats jsonb NOT NULL DEFAULT '{}'::jsonb,
  error text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS import_jobs_created_idx ON import_jobs (created_at DESC);

CREATE TABLE IF NOT EXISTS import_id_map (
  source text NOT NULL,
  source_type text NOT NULL,
  source_id text NOT NULL,
  cline_table text NOT NULL,
  cline_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source, source_type, source_id)
);

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT created_at::date, created_by, 'issues_created', COUNT(*)::bigint
FROM issues WHERE created_by IS NOT NULL
GROUP BY 1, 2
ON CONFLICT (day, user_id, metric) WHERE user_id IS NOT NULL
DO UPDATE SET value = GREATEST(usage_daily.value, EXCLUDED.value);

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT created_at::date, NULL, 'issues_created', COUNT(*)::bigint
FROM issues GROUP BY 1
ON CONFLICT (day, metric) WHERE user_id IS NULL
DO UPDATE SET value = GREATEST(usage_daily.value, EXCLUDED.value);

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT updated_at::date, created_by, 'issues_updated', COUNT(*)::bigint
FROM issues
WHERE created_by IS NOT NULL AND updated_at > created_at + interval '2 seconds'
GROUP BY 1, 2
ON CONFLICT (day, user_id, metric) WHERE user_id IS NOT NULL
DO UPDATE SET value = GREATEST(usage_daily.value, EXCLUDED.value);

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT updated_at::date, NULL, 'issues_updated', COUNT(*)::bigint
FROM issues
WHERE updated_at > created_at + interval '2 seconds'
GROUP BY 1
ON CONFLICT (day, metric) WHERE user_id IS NULL
DO UPDATE SET value = GREATEST(usage_daily.value, EXCLUDED.value);

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT created_at::date, author_id, 'comments_created', COUNT(*)::bigint
FROM issue_comments WHERE author_id IS NOT NULL
GROUP BY 1, 2
ON CONFLICT (day, user_id, metric) WHERE user_id IS NOT NULL
DO UPDATE SET value = GREATEST(usage_daily.value, EXCLUDED.value);

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT created_at::date, NULL, 'comments_created', COUNT(*)::bigint
FROM issue_comments GROUP BY 1
ON CONFLICT (day, metric) WHERE user_id IS NULL
DO UPDATE SET value = GREATEST(usage_daily.value, EXCLUDED.value);

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT created_at::date, created_by, 'documents_created', COUNT(*)::bigint
FROM docs WHERE kind = 'page' AND created_by IS NOT NULL
GROUP BY 1, 2
ON CONFLICT (day, user_id, metric) WHERE user_id IS NOT NULL
DO UPDATE SET value = GREATEST(usage_daily.value, EXCLUDED.value);

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT created_at::date, NULL, 'documents_created', COUNT(*)::bigint
FROM docs WHERE kind = 'page'
GROUP BY 1
ON CONFLICT (day, metric) WHERE user_id IS NULL
DO UPDATE SET value = GREATEST(usage_daily.value, EXCLUDED.value);

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT updated_at::date, updated_by, 'doc_edits', COUNT(*)::bigint
FROM docs
WHERE updated_by IS NOT NULL AND updated_at > created_at + interval '2 seconds'
GROUP BY 1, 2
ON CONFLICT (day, user_id, metric) WHERE user_id IS NOT NULL
DO UPDATE SET value = GREATEST(usage_daily.value, EXCLUDED.value);

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT updated_at::date, NULL, 'doc_edits', COUNT(*)::bigint
FROM docs
WHERE updated_at > created_at + interval '2 seconds'
GROUP BY 1
ON CONFLICT (day, metric) WHERE user_id IS NULL
DO UPDATE SET value = GREATEST(usage_daily.value, EXCLUDED.value);

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT created_at::date, NULL, 'projects_created', COUNT(*)::bigint
FROM projects GROUP BY 1
ON CONFLICT (day, metric) WHERE user_id IS NULL
DO UPDATE SET value = GREATEST(usage_daily.value, EXCLUDED.value);

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT created_at::date, actor_id, 'logins', COUNT(*)::bigint
FROM audit_logs
WHERE action = 'auth.login' AND actor_id IS NOT NULL
GROUP BY 1, 2
ON CONFLICT (day, user_id, metric) WHERE user_id IS NOT NULL
DO UPDATE SET value = GREATEST(usage_daily.value, EXCLUDED.value);

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT created_at::date, NULL, 'logins', COUNT(*)::bigint
FROM audit_logs
WHERE action = 'auth.login' AND actor_id IS NOT NULL
GROUP BY 1
ON CONFLICT (day, metric) WHERE user_id IS NULL
DO UPDATE SET value = GREATEST(usage_daily.value, EXCLUDED.value);

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT created_at::date, NULL, 'webhook_events', COUNT(*)::bigint
FROM webhook_deliveries GROUP BY 1
ON CONFLICT (day, metric) WHERE user_id IS NULL
DO UPDATE SET value = GREATEST(usage_daily.value, EXCLUDED.value);

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT d::date, NULL, 'storage_bytes', COALESCE((
  SELECT SUM(COALESCE(size_bytes, byte_size, 0))::bigint
  FROM media_objects
  WHERE deleted_at IS NULL AND created_at::date <= d::date
), 0)
FROM generate_series(
  COALESCE((SELECT MIN(created_at) FROM media_objects), now()),
  now(),
  interval '1 day'
) AS d
ON CONFLICT (day, metric) WHERE user_id IS NULL
DO UPDATE SET value = EXCLUDED.value;

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT d::date, NULL, 'media_files', COALESCE((
  SELECT COUNT(*)::bigint
  FROM media_objects
  WHERE deleted_at IS NULL AND created_at::date <= d::date
), 0)
FROM generate_series(
  COALESCE((SELECT MIN(created_at) FROM media_objects), now()),
  now(),
  interval '1 day'
) AS d
ON CONFLICT (day, metric) WHERE user_id IS NULL
DO UPDATE SET value = EXCLUDED.value;

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT d::date, u.uploaded_by, 'storage_bytes', COALESCE((
  SELECT SUM(COALESCE(m.size_bytes, m.byte_size, 0))::bigint
  FROM media_objects m
  WHERE m.deleted_at IS NULL AND m.uploaded_by = u.uploaded_by AND m.created_at::date <= d::date
), 0)
FROM (SELECT DISTINCT uploaded_by FROM media_objects WHERE uploaded_by IS NOT NULL AND deleted_at IS NULL) u
CROSS JOIN generate_series(
  COALESCE((SELECT MIN(created_at) FROM media_objects WHERE deleted_at IS NULL), now()),
  now(),
  interval '1 day'
) AS d
ON CONFLICT (day, user_id, metric) WHERE user_id IS NOT NULL
DO UPDATE SET value = EXCLUDED.value;

INSERT INTO usage_daily (day, user_id, metric, value)
SELECT d::date, u.uploaded_by, 'media_files', COALESCE((
  SELECT COUNT(*)::bigint
  FROM media_objects m
  WHERE m.deleted_at IS NULL AND m.uploaded_by = u.uploaded_by AND m.created_at::date <= d::date
), 0)
FROM (SELECT DISTINCT uploaded_by FROM media_objects WHERE uploaded_by IS NOT NULL AND deleted_at IS NULL) u
CROSS JOIN generate_series(
  COALESCE((SELECT MIN(created_at) FROM media_objects WHERE deleted_at IS NULL), now()),
  now(),
  interval '1 day'
) AS d
ON CONFLICT (day, user_id, metric) WHERE user_id IS NOT NULL
DO UPDATE SET value = EXCLUDED.value;

INSERT INTO usage_limits (metric, soft_limit, hard_limit) VALUES
  ('storage_bytes', 5368709120, NULL),
  ('media_files', 10000, NULL),
  ('api_calls', 100000, NULL),
  ('issues_created', NULL, NULL),
  ('issues_updated', NULL, NULL),
  ('comments_created', NULL, NULL),
  ('documents_created', NULL, NULL),
  ('doc_edits', NULL, NULL),
  ('projects_created', NULL, NULL),
  ('mcp_calls', NULL, NULL),
  ('webhook_events', NULL, NULL),
  ('logins', NULL, NULL)
ON CONFLICT (metric) DO NOTHING;

CREATE INDEX IF NOT EXISTS projects_team_idx ON projects (team_id);
CREATE INDEX IF NOT EXISTS projects_status_idx ON projects (status_id);
CREATE INDEX IF NOT EXISTS issue_views_team_idx ON issue_views (team_id);
CREATE INDEX IF NOT EXISTS issue_views_owner_idx ON issue_views (owner_id);
CREATE INDEX IF NOT EXISTS issue_views_project_idx ON issue_views (project_id);
CREATE INDEX IF NOT EXISTS external_links_repo_idx ON external_links (repo_id);
CREATE INDEX IF NOT EXISTS issue_activity_created_idx ON issue_activity (created_at);
CREATE INDEX IF NOT EXISTS notifications_user_created_idx ON notifications (user_id, created_at DESC);
`;
