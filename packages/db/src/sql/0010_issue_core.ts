export const migration0010 = `
ALTER TABLE issues ADD COLUMN IF NOT EXISTS team_number integer;
ALTER TABLE issues ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES issues(id) ON DELETE SET NULL;
ALTER TABLE issues ADD COLUMN IF NOT EXISTS due_date date;
ALTER TABLE issues ADD COLUMN IF NOT EXISTS estimate numeric(10, 2);
ALTER TABLE issues ADD COLUMN IF NOT EXISTS completed_at timestamptz;
ALTER TABLE issues ADD COLUMN IF NOT EXISTS canceled_at timestamptz;
ALTER TABLE issues ADD COLUMN IF NOT EXISTS trashed_at timestamptz;

UPDATE issues SET estimate = points WHERE estimate IS NULL AND points IS NOT NULL;

WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY team_id ORDER BY number) AS seq
  FROM issues
  WHERE team_id IS NOT NULL AND team_number IS NULL
)
UPDATE issues AS i
SET team_number = ranked.seq
FROM ranked
WHERE i.id = ranked.id;

-- The seeded team shortcode is CLN, which is also the legacy key prefix.
-- Keep CLN-<global number> pointed at the same row.
UPDATE issues AS i
SET team_number = i.number
FROM teams AS t
WHERE i.team_id = t.id AND t.key = 'CLN' AND i.team_number IS DISTINCT FROM i.number;

ALTER TABLE teams ADD COLUMN IF NOT EXISTS estimate_scale text NOT NULL DEFAULT 'points';
ALTER TABLE teams ADD COLUMN IF NOT EXISTS issue_seq integer NOT NULL DEFAULT 0;

ALTER TABLE teams DROP CONSTRAINT IF EXISTS teams_estimate_scale_check;
ALTER TABLE teams ADD CONSTRAINT teams_estimate_scale_check
  CHECK (estimate_scale IN ('none', 'points', 'fibonacci', 'tshirt', 'linear'));

UPDATE teams AS t
SET issue_seq = GREATEST(t.issue_seq, COALESCE((SELECT MAX(i.team_number) FROM issues AS i WHERE i.team_id = t.id), 0));

CREATE UNIQUE INDEX IF NOT EXISTS issues_team_number_uidx ON issues (team_id, team_number);
CREATE INDEX IF NOT EXISTS issues_parent_id_idx ON issues (parent_id);
CREATE INDEX IF NOT EXISTS issues_due_date_idx ON issues (due_date);
CREATE INDEX IF NOT EXISTS issues_trashed_at_idx ON issues (trashed_at);

CREATE TABLE IF NOT EXISTS issue_projects (
  issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  milestone_id uuid,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (issue_id, project_id)
);

INSERT INTO issue_projects (issue_id, project_id, is_primary)
SELECT id, project_id, true
FROM issues
WHERE project_id IS NOT NULL
ON CONFLICT DO NOTHING;

CREATE INDEX IF NOT EXISTS issue_projects_project_idx ON issue_projects (project_id);

CREATE TABLE IF NOT EXISTS issue_relations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  related_issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('related', 'blocks')),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (issue_id, related_issue_id, type),
  CHECK (issue_id <> related_issue_id)
);

CREATE INDEX IF NOT EXISTS issue_relations_related_idx ON issue_relations (related_issue_id, type);

CREATE TABLE IF NOT EXISTS issue_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  actor_app_id uuid,
  type text NOT NULL CHECK (type IN (
    'created', 'title', 'description', 'state', 'priority', 'assignee', 'estimate', 'due_date',
    'label_added', 'label_removed', 'project_added', 'project_removed', 'relation_added', 'relation_removed',
    'parent', 'cycle', 'team', 'sprint', 'release', 'comment', 'link_added', 'branch_linked', 'pr_linked', 'delegate'
  )),
  from_value jsonb,
  to_value jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS issue_activity_issue_created_idx ON issue_activity (issue_id, created_at);

CREATE TABLE IF NOT EXISTS issue_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('link', 'attachment', 'pr', 'branch')),
  title text NOT NULL DEFAULT '',
  url text,
  media_id uuid REFERENCES media_objects(id) ON DELETE SET NULL,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS issue_resources_issue_idx ON issue_resources (issue_id, created_at);

CREATE TABLE IF NOT EXISTS issue_time_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  duration_seconds integer,
  started_at timestamptz,
  ended_at timestamptz,
  logged_on date NOT NULL DEFAULT CURRENT_DATE,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  CHECK (duration_seconds IS NOT NULL OR started_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS issue_time_entries_issue_idx ON issue_time_entries (issue_id, logged_on);
CREATE INDEX IF NOT EXISTS issue_time_entries_user_idx ON issue_time_entries (user_id, logged_on);
CREATE UNIQUE INDEX IF NOT EXISTS issue_time_one_open_timer_idx
  ON issue_time_entries (user_id)
  WHERE started_at IS NOT NULL AND ended_at IS NULL AND duration_seconds IS NULL;
`;
