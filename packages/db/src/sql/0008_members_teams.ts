export const migration0008 = `
ALTER TABLE users ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspend_reason text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS removed_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_status_check') THEN
    ALTER TABLE users ADD CONSTRAINT users_status_check CHECK (status IN ('active', 'suspended', 'removed'));
  END IF;
END $$;

ALTER TABLE invites ADD COLUMN IF NOT EXISTS role member_role NOT NULL DEFAULT 'member';
ALTER TABLE invites ADD COLUMN IF NOT EXISTS team_ids uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE invites ADD COLUMN IF NOT EXISTS revoked_at timestamptz;

CREATE TABLE IF NOT EXISTS invite_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  label text NOT NULL DEFAULT '',
  role member_role NOT NULL DEFAULT 'member',
  team_ids uuid[] NOT NULL DEFAULT '{}',
  max_uses integer,
  use_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS invite_link_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id uuid NOT NULL REFERENCES invite_links(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  redeemed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (link_id, user_id)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'team_visibility') THEN
    CREATE TYPE team_visibility AS ENUM ('public', 'restricted', 'private');
  END IF;
END $$;

ALTER TABLE teams ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';
ALTER TABLE teams ADD COLUMN IF NOT EXISTS icon text;
ALTER TABLE teams ADD COLUMN IF NOT EXISTS visibility team_visibility NOT NULL DEFAULT 'public';
ALTER TABLE teams ADD COLUMN IF NOT EXISTS parent_team_id uuid REFERENCES teams(id) ON DELETE SET NULL;
ALTER TABLE teams ADD COLUMN IF NOT EXISTS depth smallint NOT NULL DEFAULT 1;
ALTER TABLE teams ADD COLUMN IF NOT EXISTS inherit jsonb NOT NULL DEFAULT '{"workflow":false,"labels":false,"cycles":false,"estimates":false}'::jsonb;
ALTER TABLE teams ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE teams ADD COLUMN IF NOT EXISTS archived_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'teams_depth_check') THEN
    ALTER TABLE teams ADD CONSTRAINT teams_depth_check CHECK (depth BETWEEN 1 AND 5);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS teams_parent_idx ON teams (parent_team_id);

CREATE TABLE IF NOT EXISTS team_members (
  team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('lead', 'member')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id)
);

INSERT INTO team_members (team_id, user_id, role)
SELECT teams.id, users.id, 'member'
FROM teams
CROSS JOIN users
ON CONFLICT DO NOTHING;

UPDATE teams SET visibility = 'public' WHERE visibility IS NULL;
UPDATE teams SET depth = 1 WHERE depth IS NULL OR depth < 1;
`;
