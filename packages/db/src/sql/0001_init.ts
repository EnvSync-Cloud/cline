export const migration0001 = `
CREATE TYPE workflow_state AS ENUM ('Backlog', 'Todo', 'In Progress', 'Done');
CREATE TYPE visibility AS ENUM ('internal', 'public');
CREATE TYPE rbac_role AS ENUM ('owner', 'editor', 'commenter', 'viewer');
CREATE TYPE member_role AS ENUM ('admin', 'member');
CREATE TYPE doc_kind AS ENUM ('page', 'issue_description');
CREATE TYPE media_owner_type AS ENUM ('doc', 'issue');
CREATE TYPE publish_target AS ENUM ('doc', 'board');

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  name text,
  avatar_url text,
  oidc_subject text UNIQUE,
  role member_role NOT NULL DEFAULT 'member',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  invited_by uuid REFERENCES users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE cycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE labels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  color text NOT NULL DEFAULT '#5e6ad2',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid,
  name text NOT NULL,
  rank text NOT NULL,
  visibility visibility NOT NULL DEFAULT 'internal',
  restricted boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE docs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind doc_kind NOT NULL DEFAULT 'page',
  folder_id uuid REFERENCES folders(id) ON DELETE SET NULL,
  parent_id uuid,
  title text NOT NULL DEFAULT 'Untitled',
  rank text NOT NULL DEFAULT 'a0',
  visibility visibility NOT NULL DEFAULT 'internal',
  restricted boolean NOT NULL DEFAULT false,
  plain_text text NOT NULL DEFAULT '',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE folders
  ADD CONSTRAINT folders_parent_id_fkey
  FOREIGN KEY (parent_id) REFERENCES folders(id) ON DELETE CASCADE;

ALTER TABLE docs
  ADD CONSTRAINT docs_parent_id_fkey
  FOREIGN KEY (parent_id) REFERENCES docs(id) ON DELETE CASCADE;

CREATE TABLE issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number serial NOT NULL UNIQUE,
  title text NOT NULL,
  description_doc_id uuid REFERENCES docs(id) ON DELETE SET NULL,
  state workflow_state NOT NULL DEFAULT 'Backlog',
  rank text NOT NULL,
  cycle_id uuid REFERENCES cycles(id) ON DELETE SET NULL,
  assignee_id uuid REFERENCES users(id) ON DELETE SET NULL,
  points integer,
  source text,
  external_key text UNIQUE,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX issues_state_rank_idx ON issues (state, rank);

CREATE TABLE issue_labels (
  issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  label_id uuid NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
  PRIMARY KEY (issue_id, label_id)
);

CREATE TABLE doc_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  folder_id uuid REFERENCES folders(id) ON DELETE CASCADE,
  doc_id uuid REFERENCES docs(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role rbac_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT doc_permissions_one_target CHECK (
    ((folder_id IS NOT NULL)::int + (doc_id IS NOT NULL)::int) = 1
  )
);

CREATE UNIQUE INDEX doc_permissions_folder_user ON doc_permissions (folder_id, user_id) WHERE folder_id IS NOT NULL;
CREATE UNIQUE INDEX doc_permissions_doc_user ON doc_permissions (doc_id, user_id) WHERE doc_id IS NOT NULL;

CREATE TABLE doc_yjs_snapshots (
  doc_id uuid PRIMARY KEY REFERENCES docs(id) ON DELETE CASCADE,
  state bytea NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE doc_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_id uuid NOT NULL REFERENCES docs(id) ON DELETE CASCADE,
  block_id text NOT NULL,
  author_id uuid REFERENCES users(id) ON DELETE SET NULL,
  body text NOT NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX doc_comments_doc_block_idx ON doc_comments (doc_id, block_id);

CREATE TABLE public_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type publish_target NOT NULL,
  doc_id uuid REFERENCES docs(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  html text NOT NULL,
  mdx text NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  published_by uuid REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE media_objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  object_key text NOT NULL UNIQUE,
  content_type text NOT NULL,
  byte_size integer,
  owner_type media_owner_type NOT NULL,
  owner_id uuid NOT NULL,
  uploaded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION cline_audit_logs_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END;
$$;

CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION cline_audit_logs_append_only();
`;
