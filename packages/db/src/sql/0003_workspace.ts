export const migration0003 = `
CREATE TABLE teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  key text NOT NULL UNIQUE,
  color text NOT NULL DEFAULT '#5e6ad2',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE boards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid REFERENCES teams(id) ON DELETE CASCADE,
  name text NOT NULL,
  rank text NOT NULL DEFAULT 'a0',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid REFERENCES teams(id) ON DELETE SET NULL,
  name text NOT NULL,
  summary text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'planned',
  health text NOT NULL DEFAULT 'none',
  priority text NOT NULL DEFAULT 'none',
  lead_id uuid REFERENCES users(id) ON DELETE SET NULL,
  target_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE issue_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  board_id uuid REFERENCES boards(id) ON DELETE CASCADE,
  team_id uuid REFERENCES teams(id) ON DELETE CASCADE,
  project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  assignee_id uuid REFERENCES users(id) ON DELETE SET NULL,
  state workflow_state,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE issues ADD COLUMN board_id uuid REFERENCES boards(id) ON DELETE SET NULL;
ALTER TABLE issues ADD COLUMN team_id uuid REFERENCES teams(id) ON DELETE SET NULL;
ALTER TABLE issues ADD COLUMN project_id uuid REFERENCES projects(id) ON DELETE SET NULL;

INSERT INTO teams (name, key, color) VALUES
  ('Cline', 'CLN', '#5e6ad2'),
  ('Engineering', 'ENG', '#4cb782');

INSERT INTO boards (team_id, name, rank)
SELECT id, 'General', 'a0' FROM teams WHERE key = 'CLN';
INSERT INTO boards (team_id, name, rank)
SELECT id, 'Product', 'a1' FROM teams WHERE key = 'CLN';
INSERT INTO boards (team_id, name, rank)
SELECT id, 'Active', 'a0' FROM teams WHERE key = 'ENG';

UPDATE issues
SET team_id = (SELECT id FROM teams WHERE key = 'CLN'),
    board_id = (
      SELECT boards.id FROM boards
      INNER JOIN teams ON teams.id = boards.team_id
      WHERE teams.key = 'CLN' AND boards.name = 'General'
    );

CREATE INDEX issues_board_idx ON issues (board_id);
CREATE INDEX issues_team_idx ON issues (team_id);
CREATE INDEX issues_project_idx ON issues (project_id);
`;
