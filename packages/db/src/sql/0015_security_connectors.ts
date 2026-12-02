export const migration0015 = `
ALTER TYPE media_owner_type ADD VALUE IF NOT EXISTS 'project';
ALTER TYPE media_owner_type ADD VALUE IF NOT EXISTS 'comment';
ALTER TYPE media_owner_type ADD VALUE IF NOT EXISTS 'template';
ALTER TYPE media_owner_type ADD VALUE IF NOT EXISTS 'emoji';

CREATE TABLE IF NOT EXISTS passkeys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id text NOT NULL UNIQUE,
  public_key bytea NOT NULL,
  counter bigint NOT NULL DEFAULT 0,
  transports text[] NOT NULL DEFAULT '{}',
  device_name text NOT NULL DEFAULT '',
  backed_up boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE INDEX IF NOT EXISTS passkeys_user_id_idx ON passkeys (user_id);

CREATE TABLE IF NOT EXISTS auth_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  challenge text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('register', 'login')),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_challenges_lookup_idx ON auth_challenges (challenge, purpose);

CREATE TABLE IF NOT EXISTS personal_api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  scopes text[] NOT NULL DEFAULT '{}',
  last_used_at timestamptz,
  last_used_ip text,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS personal_api_keys_user_id_idx ON personal_api_keys (user_id);

ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_agent text;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip text;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS device_label text;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_active_at timestamptz;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS revoked_at timestamptz;
CREATE INDEX IF NOT EXISTS sessions_user_active_idx ON sessions (user_id, revoked_at);

CREATE TABLE IF NOT EXISTS mcp_connectors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL CHECK (scope IN ('workspace', 'user')),
  owner_id uuid REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL,
  url text NOT NULL,
  transport text NOT NULL DEFAULT 'streamable_http' CHECK (transport IN ('streamable_http', 'sse')),
  auth_type text NOT NULL DEFAULT 'none' CHECK (auth_type IN ('none', 'bearer', 'header')),
  secret_enc text,
  headers_enc text,
  enabled boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'unknown',
  last_error text,
  tools_cache jsonb NOT NULL DEFAULT '[]'::jsonb,
  tools_checked_at timestamptz,
  allowed_roles text[] NOT NULL DEFAULT '{admin,member}',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS mcp_connectors_workspace_slug_idx ON mcp_connectors (slug) WHERE scope = 'workspace';
CREATE UNIQUE INDEX IF NOT EXISTS mcp_connectors_user_slug_idx ON mcp_connectors (owner_id, slug) WHERE scope = 'user';

ALTER TABLE media_objects ADD COLUMN IF NOT EXISTS size_bytes integer;
ALTER TABLE media_objects ADD COLUMN IF NOT EXISTS mime text;
ALTER TABLE media_objects ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
UPDATE media_objects SET size_bytes = byte_size WHERE size_bytes IS NULL AND byte_size IS NOT NULL;
UPDATE media_objects SET mime = content_type WHERE mime IS NULL AND content_type IS NOT NULL;

CREATE TABLE IF NOT EXISTS media_links (
  media_id uuid NOT NULL REFERENCES media_objects(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (media_id, entity_type, entity_id)
);
CREATE INDEX IF NOT EXISTS media_links_entity_idx ON media_links (entity_type, entity_id);

ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS session_ttl_seconds integer;
ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS allow_member_api_keys boolean NOT NULL DEFAULT true;

INSERT INTO media_links (media_id, entity_type, entity_id)
SELECT media_id, 'issue', issue_id FROM issue_resources WHERE media_id IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO media_links (media_id, entity_type, entity_id)
SELECT media_id, 'emoji', id FROM custom_emojis
ON CONFLICT DO NOTHING;

INSERT INTO media_links (media_id, entity_type, entity_id)
SELECT logo_media_id, 'workspace', '00000000-0000-4000-8000-000000000001'::uuid
FROM workspace_settings WHERE logo_media_id IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO media_links (media_id, entity_type, entity_id)
SELECT m.id, 'issue', i.id
FROM issues i
JOIN media_objects m ON position(m.id::text in i.description) > 0
ON CONFLICT DO NOTHING;

INSERT INTO media_links (media_id, entity_type, entity_id)
SELECT m.id, 'comment', c.id
FROM issue_comments c
JOIN media_objects m ON position(m.id::text in c.body) > 0
ON CONFLICT DO NOTHING;

INSERT INTO media_links (media_id, entity_type, entity_id)
SELECT m.id, 'doc', d.id
FROM docs d
JOIN media_objects m ON position(m.id::text in d.plain_text) > 0
ON CONFLICT DO NOTHING;

INSERT INTO media_links (media_id, entity_type, entity_id)
SELECT m.id, 'template', t.id
FROM issue_templates t
JOIN media_objects m ON position(m.id::text in t.body_md) > 0
ON CONFLICT DO NOTHING;

INSERT INTO media_links (media_id, entity_type, entity_id)
SELECT m.id, 'template', t.id
FROM doc_templates t
JOIN media_objects m ON position(m.id::text in t.plain_text) > 0
ON CONFLICT DO NOTHING;

INSERT INTO media_links (media_id, entity_type, entity_id)
SELECT m.id, 'comment', c.id
FROM doc_comments c
JOIN media_objects m ON position(m.id::text in c.body) > 0
ON CONFLICT DO NOTHING;
`;
