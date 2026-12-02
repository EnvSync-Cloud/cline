export const migration0011 = `
ALTER TABLE labels ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';
ALTER TABLE labels ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES labels(id) ON DELETE SET NULL;
ALTER TABLE labels ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'issue';
ALTER TABLE labels ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE labels ADD COLUMN IF NOT EXISTS team_id uuid REFERENCES teams(id) ON DELETE SET NULL;

ALTER TABLE labels DROP CONSTRAINT IF EXISTS labels_scope_check;
ALTER TABLE labels ADD CONSTRAINT labels_scope_check CHECK (scope IN ('issue', 'project'));

WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY scope, lower(name) ORDER BY created_at, id) AS n
  FROM labels
)
UPDATE labels
SET name = name || ' (' || substr(id::text, 1, 8) || ')',
    archived_at = COALESCE(archived_at, now())
WHERE id IN (SELECT id FROM ranked WHERE n > 1);

ALTER TABLE labels DROP CONSTRAINT IF EXISTS labels_name_key;
DROP INDEX IF EXISTS labels_name_key;

CREATE UNIQUE INDEX IF NOT EXISTS labels_scope_lower_name_uidx ON labels (scope, lower(name));
CREATE INDEX IF NOT EXISTS labels_parent_idx ON labels (parent_id);
CREATE INDEX IF NOT EXISTS labels_team_idx ON labels (team_id);

CREATE TABLE IF NOT EXISTS issue_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  team_id uuid REFERENCES teams(id) ON DELETE SET NULL,
  title_template text NOT NULL DEFAULT '',
  body_md text NOT NULL DEFAULT '',
  label_ids uuid[] NOT NULL DEFAULT '{}',
  defaults jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS issue_templates_team_idx ON issue_templates (team_id);

CREATE TABLE IF NOT EXISTS doc_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  icon text,
  team_id uuid REFERENCES teams(id) ON DELETE SET NULL,
  yjs_state bytea,
  plain_text text NOT NULL DEFAULT '',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS doc_templates_team_idx ON doc_templates (team_id);

ALTER TABLE docs ADD COLUMN IF NOT EXISTS team_id uuid REFERENCES teams(id) ON DELETE SET NULL;
ALTER TABLE docs ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES projects(id) ON DELETE SET NULL;
ALTER TABLE docs ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES users(id) ON DELETE SET NULL;

UPDATE docs SET owner_id = created_by WHERE owner_id IS NULL AND created_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS docs_team_id_idx ON docs (team_id);
CREATE INDEX IF NOT EXISTS docs_project_id_idx ON docs (project_id);
`;
