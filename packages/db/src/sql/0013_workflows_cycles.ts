export const migration0013 = `
CREATE TABLE IF NOT EXISTS workflows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  scope text NOT NULL DEFAULT 'workspace',
  team_id uuid REFERENCES teams(id) ON DELETE CASCADE,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE workflows DROP CONSTRAINT IF EXISTS workflows_scope_check;
ALTER TABLE workflows ADD CONSTRAINT workflows_scope_check CHECK (scope IN ('workspace', 'team', 'project', 'board'));
CREATE UNIQUE INDEX IF NOT EXISTS workflows_one_default ON workflows (is_default) WHERE is_default;

CREATE TABLE IF NOT EXISTS workflow_states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id uuid NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL,
  color text NOT NULL DEFAULT '#5e6ad2',
  position integer NOT NULL DEFAULT 0,
  is_initial boolean NOT NULL DEFAULT false,
  is_release boolean NOT NULL DEFAULT false
);

ALTER TABLE workflow_states DROP CONSTRAINT IF EXISTS workflow_states_category_check;
ALTER TABLE workflow_states ADD CONSTRAINT workflow_states_category_check
  CHECK (category IN ('backlog', 'unstarted', 'started', 'completed', 'canceled'));
CREATE INDEX IF NOT EXISTS workflow_states_workflow_idx ON workflow_states (workflow_id, position);

CREATE TABLE IF NOT EXISTS workflow_transitions (
  workflow_id uuid NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  from_state_id uuid NOT NULL REFERENCES workflow_states(id) ON DELETE CASCADE,
  to_state_id uuid NOT NULL REFERENCES workflow_states(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  requires_release_date boolean NOT NULL DEFAULT false,
  PRIMARY KEY (workflow_id, from_state_id, to_state_id)
);

INSERT INTO workflows (name, scope, is_default)
SELECT 'Default', 'workspace', true
WHERE NOT EXISTS (SELECT 1 FROM workflows WHERE is_default);

INSERT INTO workflow_states (workflow_id, name, category, color, position, is_initial, is_release)
SELECT w.id, v.name, v.category, v.color, v.position, v.is_initial, false
FROM workflows w
JOIN (VALUES
  ('Backlog', 'backlog', '#6b7280', 0, true),
  ('Todo', 'unstarted', '#5e6ad2', 1, false),
  ('In Progress', 'started', '#f2c94c', 2, false),
  ('Done', 'completed', '#4cb782', 3, false)
) AS v(name, category, color, position, is_initial) ON true
WHERE w.is_default
  AND NOT EXISTS (
    SELECT 1 FROM workflow_states s WHERE s.workflow_id = w.id AND s.name = v.name
  );

INSERT INTO workflow_transitions (workflow_id, from_state_id, to_state_id, name, requires_release_date)
SELECT f.workflow_id, f.id, t.id, t.name, false
FROM workflow_states f
JOIN workflow_states t ON t.workflow_id = f.workflow_id AND t.id <> f.id
JOIN workflows w ON w.id = f.workflow_id AND w.is_default
ON CONFLICT DO NOTHING;

INSERT INTO workflows (name, scope, is_default)
SELECT 'Release flow', 'workspace', false
WHERE NOT EXISTS (SELECT 1 FROM workflows WHERE name = 'Release flow');

INSERT INTO workflow_states (workflow_id, name, category, color, position, is_initial, is_release)
SELECT w.id, v.name, v.category, v.color, v.position, v.is_initial, v.is_release
FROM workflows w
JOIN (VALUES
  ('To-Do', 'unstarted', '#5e6ad2', 0, true, false),
  ('In Progress', 'started', '#f2c94c', 1, false, false),
  ('Ready to Release', 'started', '#f2994a', 2, false, false),
  ('Released', 'completed', '#4cb782', 3, false, true)
) AS v(name, category, color, position, is_initial, is_release) ON true
WHERE w.name = 'Release flow'
  AND NOT EXISTS (
    SELECT 1 FROM workflow_states s WHERE s.workflow_id = w.id AND s.name = v.name
  );

INSERT INTO workflow_transitions (workflow_id, from_state_id, to_state_id, name, requires_release_date)
SELECT w.id, src.id, dst.id, dst.name, pair.requires_release
FROM workflows w
JOIN (VALUES
  ('To-Do', 'In Progress', false),
  ('In Progress', 'To-Do', false),
  ('In Progress', 'Ready to Release', false),
  ('Ready to Release', 'In Progress', false),
  ('Ready to Release', 'Released', true)
) AS pair(from_name, to_name, requires_release) ON true
JOIN workflow_states src ON src.workflow_id = w.id AND src.name = pair.from_name
JOIN workflow_states dst ON dst.workflow_id = w.id AND dst.name = pair.to_name
WHERE w.name = 'Release flow'
ON CONFLICT DO NOTHING;

ALTER TABLE projects ADD COLUMN IF NOT EXISTS workflow_id uuid REFERENCES workflows(id) ON DELETE SET NULL;
ALTER TABLE boards ADD COLUMN IF NOT EXISTS workflow_id uuid REFERENCES workflows(id) ON DELETE SET NULL;

ALTER TABLE issues ADD COLUMN IF NOT EXISTS workflow_state_id uuid REFERENCES workflow_states(id) ON DELETE SET NULL;
ALTER TABLE issues ADD COLUMN IF NOT EXISTS release_date date;
ALTER TABLE issues ADD COLUMN IF NOT EXISTS release_id uuid;
ALTER TABLE issues ADD COLUMN IF NOT EXISTS sprint_id uuid;

UPDATE issues i
SET workflow_state_id = s.id
FROM workflow_states s
JOIN workflows w ON w.id = s.workflow_id AND w.is_default
WHERE i.workflow_state_id IS NULL
  AND s.name = CASE i.state::text
    WHEN 'Backlog' THEN 'Backlog'
    WHEN 'Todo' THEN 'Todo'
    WHEN 'In Progress' THEN 'In Progress'
    WHEN 'Done' THEN 'Done'
    ELSE 'Backlog'
  END;

CREATE INDEX IF NOT EXISTS issues_workflow_state_idx ON issues (workflow_state_id);
CREATE INDEX IF NOT EXISTS issues_sprint_idx ON issues (sprint_id);
CREATE INDEX IF NOT EXISTS issues_release_idx ON issues (release_id);

CREATE TABLE IF NOT EXISTS releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  version text NOT NULL DEFAULT '',
  tag_name text NOT NULL DEFAULT '',
  repo_id uuid,
  target_sha text,
  release_date date,
  status text NOT NULL DEFAULT 'unreleased',
  notes_md text NOT NULL DEFAULT '',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE releases DROP CONSTRAINT IF EXISTS releases_status_check;
ALTER TABLE releases ADD CONSTRAINT releases_status_check CHECK (status IN ('unreleased', 'released', 'archived'));

CREATE TABLE IF NOT EXISTS release_issues (
  release_id uuid NOT NULL REFERENCES releases(id) ON DELETE CASCADE,
  issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  PRIMARY KEY (release_id, issue_id)
);

DO $$ BEGIN
  ALTER TABLE issues
    ADD CONSTRAINT issues_release_id_fkey FOREIGN KEY (release_id) REFERENCES releases(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS sprints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid REFERENCES teams(id) ON DELETE CASCADE,
  board_id uuid REFERENCES boards(id) ON DELETE SET NULL,
  name text NOT NULL,
  goal text NOT NULL DEFAULT '',
  starts_at timestamptz,
  ends_at timestamptz,
  status text NOT NULL DEFAULT 'planned',
  completed_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE sprints DROP CONSTRAINT IF EXISTS sprints_status_check;
ALTER TABLE sprints ADD CONSTRAINT sprints_status_check CHECK (status IN ('planned', 'active', 'completed'));
CREATE INDEX IF NOT EXISTS sprints_team_idx ON sprints (team_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS sprints_one_active_team ON sprints (team_id) WHERE status = 'active' AND board_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS sprints_one_active_board ON sprints (board_id) WHERE status = 'active' AND board_id IS NOT NULL;

DO $$ BEGIN
  ALTER TABLE issues
    ADD CONSTRAINT issues_sprint_id_fkey FOREIGN KEY (sprint_id) REFERENCES sprints(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE cycles ADD COLUMN IF NOT EXISTS team_id uuid REFERENCES teams(id) ON DELETE CASCADE;
ALTER TABLE cycles ADD COLUMN IF NOT EXISTS number integer;
ALTER TABLE cycles ADD COLUMN IF NOT EXISTS auto_generated boolean NOT NULL DEFAULT false;
ALTER TABLE cycles ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'upcoming';
ALTER TABLE cycles ADD COLUMN IF NOT EXISTS completed_at timestamptz;

ALTER TABLE cycles DROP CONSTRAINT IF EXISTS cycles_status_check;
ALTER TABLE cycles ADD CONSTRAINT cycles_status_check CHECK (status IN ('upcoming', 'active', 'completed'));
CREATE INDEX IF NOT EXISTS cycles_team_idx ON cycles (team_id, starts_at);

CREATE TABLE IF NOT EXISTS team_cycle_settings (
  team_id uuid PRIMARY KEY REFERENCES teams(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  duration_weeks smallint NOT NULL DEFAULT 2,
  start_day smallint NOT NULL DEFAULT 1,
  cooldown_weeks smallint NOT NULL DEFAULT 0,
  upcoming_count smallint NOT NULL DEFAULT 2,
  auto_add_started boolean NOT NULL DEFAULT false,
  rollover_unfinished boolean NOT NULL DEFAULT true,
  CHECK (duration_weeks BETWEEN 1 AND 8),
  CHECK (start_day BETWEEN 0 AND 6),
  CHECK (cooldown_weeks BETWEEN 0 AND 8),
  CHECK (upcoming_count BETWEEN 0 AND 8)
);

CREATE TABLE IF NOT EXISTS cycle_daily_stats (
  cycle_id uuid NOT NULL REFERENCES cycles(id) ON DELETE CASCADE,
  day date NOT NULL,
  scope integer NOT NULL DEFAULT 0,
  started integer NOT NULL DEFAULT 0,
  completed integer NOT NULL DEFAULT 0,
  PRIMARY KEY (cycle_id, day)
);

CREATE TABLE IF NOT EXISTS deploy_scripts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  language text NOT NULL,
  source text NOT NULL,
  timeout_ms integer NOT NULL DEFAULT 15000,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE deploy_scripts DROP CONSTRAINT IF EXISTS deploy_scripts_language_check;
ALTER TABLE deploy_scripts ADD CONSTRAINT deploy_scripts_language_check CHECK (language IN ('javascript', 'shell'));

CREATE TABLE IF NOT EXISTS deploy_bindings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  script_id uuid NOT NULL REFERENCES deploy_scripts(id) ON DELETE CASCADE,
  trigger text NOT NULL,
  workflow_state_id uuid REFERENCES workflow_states(id) ON DELETE CASCADE,
  team_id uuid REFERENCES teams(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE deploy_bindings DROP CONSTRAINT IF EXISTS deploy_bindings_trigger_check;
ALTER TABLE deploy_bindings ADD CONSTRAINT deploy_bindings_trigger_check CHECK (trigger IN ('workflow_stage', 'sprint_complete'));
ALTER TABLE deploy_bindings DROP CONSTRAINT IF EXISTS deploy_bindings_target_check;
ALTER TABLE deploy_bindings ADD CONSTRAINT deploy_bindings_target_check CHECK (
  (trigger = 'workflow_stage' AND workflow_state_id IS NOT NULL)
  OR (trigger = 'sprint_complete')
);
CREATE INDEX IF NOT EXISTS deploy_bindings_state_idx ON deploy_bindings (workflow_state_id);
CREATE INDEX IF NOT EXISTS deploy_bindings_team_idx ON deploy_bindings (team_id);

CREATE TABLE IF NOT EXISTS deploy_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  script_id uuid REFERENCES deploy_scripts(id) ON DELETE SET NULL,
  binding_id uuid REFERENCES deploy_bindings(id) ON DELETE SET NULL,
  trigger text NOT NULL,
  status text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  stdout text NOT NULL DEFAULT '',
  stderr text NOT NULL DEFAULT '',
  exit_code integer,
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  issue_id uuid REFERENCES issues(id) ON DELETE SET NULL,
  sprint_id uuid REFERENCES sprints(id) ON DELETE SET NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

ALTER TABLE deploy_runs DROP CONSTRAINT IF EXISTS deploy_runs_status_check;
ALTER TABLE deploy_runs ADD CONSTRAINT deploy_runs_status_check CHECK (status IN ('succeeded', 'failed'));
CREATE INDEX IF NOT EXISTS deploy_runs_script_idx ON deploy_runs (script_id, started_at DESC);
`;
