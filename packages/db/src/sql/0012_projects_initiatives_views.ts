export const migration0012 = `
ALTER TABLE projects ADD COLUMN IF NOT EXISTS icon text;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT '#5e6ad2';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS start_date date;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS description_doc_id uuid;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS status_id uuid;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS completed_at timestamptz;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS canceled_at timestamptz;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS public_on_roadmap boolean NOT NULL DEFAULT false;

UPDATE projects SET health = 'none' WHERE health IS NULL OR health NOT IN ('on_track', 'at_risk', 'off_track', 'none');
UPDATE projects SET priority = 'none' WHERE priority IS NULL OR priority NOT IN ('none', 'urgent', 'high', 'medium', 'low');

ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_health_check;
ALTER TABLE projects ADD CONSTRAINT projects_health_check CHECK (health IN ('on_track', 'at_risk', 'off_track', 'none'));
ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_priority_check;
ALTER TABLE projects ADD CONSTRAINT projects_priority_check CHECK (priority IN ('none', 'urgent', 'high', 'medium', 'low'));

DO $$ BEGIN
  ALTER TABLE projects
    ADD CONSTRAINT projects_description_doc_id_fkey FOREIGN KEY (description_doc_id) REFERENCES docs(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS project_statuses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text NOT NULL,
  color text NOT NULL DEFAULT '#5e6ad2',
  position integer NOT NULL DEFAULT 0
);

ALTER TABLE project_statuses DROP CONSTRAINT IF EXISTS project_statuses_category_check;
ALTER TABLE project_statuses ADD CONSTRAINT project_statuses_category_check
  CHECK (category IN ('backlog', 'planned', 'started', 'completed', 'canceled'));

INSERT INTO project_statuses (name, category, color, position)
SELECT v.name, v.category, v.color, v.position
FROM (VALUES
  ('Backlog', 'backlog', '#6b7280', 0),
  ('Planned', 'planned', '#5e6ad2', 1),
  ('In Progress', 'started', '#f2c94c', 2),
  ('Completed', 'completed', '#4cb782', 3),
  ('Cancelled', 'canceled', '#eb5757', 4)
) AS v(name, category, color, position)
WHERE NOT EXISTS (SELECT 1 FROM project_statuses ps WHERE lower(ps.name) = lower(v.name));

UPDATE projects p
SET status_id = s.id
FROM project_statuses s
WHERE p.status_id IS NULL
  AND (
    (lower(p.status) IN ('backlog') AND s.category = 'backlog')
    OR (lower(p.status) IN ('planned', 'plan') AND s.category = 'planned')
    OR (lower(p.status) IN ('started', 'in progress', 'active') AND s.category = 'started')
    OR (lower(p.status) IN ('completed', 'done', 'complete') AND s.category = 'completed')
    OR (lower(p.status) IN ('canceled', 'cancelled') AND s.category = 'canceled')
  );

UPDATE projects
SET status_id = (SELECT id FROM project_statuses WHERE category = 'planned' ORDER BY position LIMIT 1)
WHERE status_id IS NULL;

UPDATE projects p
SET status = s.category
FROM project_statuses s
WHERE p.status_id = s.id AND p.status IS DISTINCT FROM s.category;

DO $$ BEGIN
  ALTER TABLE projects
    ADD CONSTRAINT projects_status_id_fkey FOREIGN KEY (status_id) REFERENCES project_statuses(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS project_teams (
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  PRIMARY KEY (project_id, team_id)
);

INSERT INTO project_teams (project_id, team_id)
SELECT id, team_id FROM projects WHERE team_id IS NOT NULL
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS project_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  target_date date,
  position integer NOT NULL DEFAULT 0,
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS project_milestones_project_idx ON project_milestones (project_id, position);

DO $$ BEGIN
  ALTER TABLE issue_projects
    ADD CONSTRAINT issue_projects_milestone_id_fkey FOREIGN KEY (milestone_id) REFERENCES project_milestones(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS project_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  author_id uuid REFERENCES users(id) ON DELETE SET NULL,
  health text NOT NULL DEFAULT 'none',
  body_md text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE project_updates DROP CONSTRAINT IF EXISTS project_updates_health_check;
ALTER TABLE project_updates ADD CONSTRAINT project_updates_health_check CHECK (health IN ('on_track', 'at_risk', 'off_track', 'none'));
CREATE INDEX IF NOT EXISTS project_updates_project_idx ON project_updates (project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS project_label_links (
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  label_id uuid NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  PRIMARY KEY (project_id, label_id)
);

CREATE TABLE IF NOT EXISTS project_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  defaults jsonb NOT NULL DEFAULT '{}'::jsonb,
  body_md text NOT NULL DEFAULT '',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_daily_stats (
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  day date NOT NULL,
  scope_count integer NOT NULL DEFAULT 0,
  started_count integer NOT NULL DEFAULT 0,
  completed_count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (project_id, day)
);

CREATE TABLE IF NOT EXISTS initiatives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'proposed',
  health text NOT NULL DEFAULT 'none',
  owner_id uuid REFERENCES users(id) ON DELETE SET NULL,
  target_date date,
  icon text,
  color text NOT NULL DEFAULT '#5e6ad2',
  public_on_roadmap boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE initiatives DROP CONSTRAINT IF EXISTS initiatives_status_check;
ALTER TABLE initiatives ADD CONSTRAINT initiatives_status_check CHECK (status IN ('proposed', 'planned', 'active', 'completed', 'canceled'));
ALTER TABLE initiatives DROP CONSTRAINT IF EXISTS initiatives_health_check;
ALTER TABLE initiatives ADD CONSTRAINT initiatives_health_check CHECK (health IN ('on_track', 'at_risk', 'off_track', 'none'));

CREATE TABLE IF NOT EXISTS initiative_projects (
  initiative_id uuid NOT NULL REFERENCES initiatives(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  PRIMARY KEY (initiative_id, project_id)
);

CREATE TABLE IF NOT EXISTS initiative_links (
  parent_id uuid NOT NULL REFERENCES initiatives(id) ON DELETE CASCADE,
  child_id uuid NOT NULL REFERENCES initiatives(id) ON DELETE CASCADE,
  PRIMARY KEY (parent_id, child_id),
  CHECK (parent_id <> child_id)
);

CREATE TABLE IF NOT EXISTS initiative_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  initiative_id uuid NOT NULL REFERENCES initiatives(id) ON DELETE CASCADE,
  author_id uuid REFERENCES users(id) ON DELETE SET NULL,
  health text NOT NULL DEFAULT 'none',
  body_md text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE initiative_updates DROP CONSTRAINT IF EXISTS initiative_updates_health_check;
ALTER TABLE initiative_updates ADD CONSTRAINT initiative_updates_health_check CHECK (health IN ('on_track', 'at_risk', 'off_track', 'none'));
CREATE INDEX IF NOT EXISTS initiative_updates_idx ON initiative_updates (initiative_id, created_at DESC);

ALTER TABLE issue_views ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';
ALTER TABLE issue_views ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'personal';
ALTER TABLE issue_views ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE issue_views ADD COLUMN IF NOT EXISTS filters jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE issue_views ADD COLUMN IF NOT EXISTS layout text NOT NULL DEFAULT 'list';
ALTER TABLE issue_views ADD COLUMN IF NOT EXISTS group_by text;
ALTER TABLE issue_views ADD COLUMN IF NOT EXISTS sort jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE issue_views ADD COLUMN IF NOT EXISTS display jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE issue_views ADD COLUMN IF NOT EXISTS shared boolean NOT NULL DEFAULT false;
ALTER TABLE issue_views ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE issue_views DROP CONSTRAINT IF EXISTS issue_views_scope_check;
ALTER TABLE issue_views ADD CONSTRAINT issue_views_scope_check CHECK (scope IN ('personal', 'team', 'workspace'));
ALTER TABLE issue_views DROP CONSTRAINT IF EXISTS issue_views_layout_check;
ALTER TABLE issue_views ADD CONSTRAINT issue_views_layout_check CHECK (layout IN ('board', 'list'));

UPDATE issue_views SET owner_id = created_by WHERE owner_id IS NULL AND created_by IS NOT NULL;
UPDATE issue_views SET scope = 'team' WHERE scope = 'personal' AND team_id IS NOT NULL;

UPDATE issue_views
SET filters = jsonb_build_object('all', (
  SELECT COALESCE(jsonb_agg(clause), '[]'::jsonb) FROM (
    SELECT jsonb_build_object('field', 'state', 'op', 'eq', 'value', state::text) AS clause
    FROM issue_views src WHERE src.id = issue_views.id AND src.state IS NOT NULL
    UNION ALL
    SELECT jsonb_build_object('field', 'assignee', 'op', 'eq', 'value', assignee_id::text)
    FROM issue_views src WHERE src.id = issue_views.id AND src.assignee_id IS NOT NULL
    UNION ALL
    SELECT jsonb_build_object('field', 'project', 'op', 'eq', 'value', project_id::text)
    FROM issue_views src WHERE src.id = issue_views.id AND src.project_id IS NOT NULL
    UNION ALL
    SELECT jsonb_build_object('field', 'team', 'op', 'eq', 'value', team_id::text)
    FROM issue_views src WHERE src.id = issue_views.id AND src.team_id IS NOT NULL
  ) clauses
))
WHERE filters = '{}'::jsonb;

INSERT INTO issue_views (name, description, scope, filters, layout, shared)
SELECT 'All issues', 'Every issue in the workspace', 'workspace', '{"all":[]}'::jsonb, 'list', true
WHERE NOT EXISTS (SELECT 1 FROM issue_views WHERE scope = 'workspace' AND name = 'All issues');

ALTER TABLE issues ADD COLUMN IF NOT EXISTS public_on_roadmap boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public_roadmaps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  published boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public_roadmaps DROP CONSTRAINT IF EXISTS public_roadmaps_slug_check;
ALTER TABLE public_roadmaps ADD CONSTRAINT public_roadmaps_slug_check CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$');

ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS initiative_defaults jsonb NOT NULL DEFAULT '{"status":"proposed","health":"none"}'::jsonb;
ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS release_defaults jsonb NOT NULL DEFAULT '{"status":"unreleased"}'::jsonb;
`;
