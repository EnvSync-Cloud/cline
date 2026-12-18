export const migration0025 = `
ALTER TABLE issues ADD COLUMN IF NOT EXISTS comment_text text NOT NULL DEFAULT '';

UPDATE issues i
SET comment_text = COALESCE((
  SELECT string_agg(c.body, E'\\n' ORDER BY c.created_at)
  FROM issue_comments c
  WHERE c.issue_id = i.id
), '')
WHERE EXISTS (SELECT 1 FROM issue_comments c WHERE c.issue_id = i.id);

CREATE TABLE IF NOT EXISTS knowledge_config (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  pinecone_key_enc text,
  pinecone_host text NOT NULL DEFAULT '',
  embedding_model text NOT NULL DEFAULT '',
  embedding_user_id uuid REFERENCES users (id) ON DELETE SET NULL,
  include_comments boolean NOT NULL DEFAULT false,
  include_restricted boolean NOT NULL DEFAULT false,
  dimensions integer,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO knowledge_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS knowledge_dirty (
  source_type text NOT NULL CHECK (source_type IN ('doc', 'issue', 'release', 'project', 'initiative')),
  source_id uuid NOT NULL,
  reason text NOT NULL DEFAULT 'upsert' CHECK (reason IN ('upsert', 'delete')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_type, source_id)
);

CREATE TABLE IF NOT EXISTS index_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode text NOT NULL,
  model text NOT NULL DEFAULT '',
  status text NOT NULL,
  chunk_count integer NOT NULL DEFAULT 0,
  deleted_count integer NOT NULL DEFAULT 0,
  source_count integer NOT NULL DEFAULT 0,
  include_comments boolean NOT NULL DEFAULT false,
  include_restricted boolean NOT NULL DEFAULT false,
  dimensions integer,
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS index_runs_started_idx ON index_runs (started_at DESC);

CREATE TABLE IF NOT EXISTS knowledge_chunks (
  vector_id text PRIMARY KEY,
  source_type text NOT NULL,
  source_id uuid NOT NULL,
  namespace text NOT NULL,
  content_hash text NOT NULL,
  model text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS knowledge_chunks_source_idx ON knowledge_chunks (source_type, source_id);

CREATE OR REPLACE FUNCTION knowledge_mark(p_type text, p_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO knowledge_dirty (source_type, source_id, reason)
  VALUES (p_type, p_id, p_reason)
  ON CONFLICT (source_type, source_id)
  DO UPDATE SET reason = EXCLUDED.reason, created_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION knowledge_docs_touch()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM knowledge_mark('doc', OLD.id, 'delete');
    RETURN OLD;
  END IF;
  PERFORM knowledge_mark('doc', NEW.id, 'upsert');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS knowledge_docs_touch ON docs;
CREATE TRIGGER knowledge_docs_touch
AFTER INSERT OR DELETE OR UPDATE OF title, plain_text, visibility, restricted, team_id, project_id
ON docs
FOR EACH ROW EXECUTE FUNCTION knowledge_docs_touch();

CREATE OR REPLACE FUNCTION knowledge_issues_touch()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM knowledge_mark('issue', OLD.id, 'delete');
    RETURN OLD;
  END IF;
  PERFORM knowledge_mark('issue', NEW.id, CASE WHEN NEW.trashed_at IS NOT NULL THEN 'delete' ELSE 'upsert' END);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS knowledge_issues_touch ON issues;
CREATE TRIGGER knowledge_issues_touch
AFTER INSERT OR DELETE OR UPDATE OF title, description, trashed_at, team_id, project_id, public_on_roadmap
ON issues
FOR EACH ROW EXECUTE FUNCTION knowledge_issues_touch();

CREATE OR REPLACE FUNCTION issues_refresh_comment_text()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  target uuid;
BEGIN
  target := COALESCE(NEW.issue_id, OLD.issue_id);
  UPDATE issues
  SET comment_text = COALESCE((
    SELECT string_agg(body, E'\\n' ORDER BY created_at)
    FROM issue_comments
    WHERE issue_id = target
  ), '')
  WHERE id = target;
  PERFORM knowledge_mark('issue', target, 'upsert');
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS issues_refresh_comment_text ON issue_comments;
CREATE TRIGGER issues_refresh_comment_text
AFTER INSERT OR UPDATE OF body OR DELETE
ON issue_comments
FOR EACH ROW EXECUTE FUNCTION issues_refresh_comment_text();

CREATE OR REPLACE FUNCTION knowledge_releases_touch()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM knowledge_mark('release', OLD.id, 'delete');
    RETURN OLD;
  END IF;
  PERFORM knowledge_mark('release', NEW.id, 'upsert');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS knowledge_releases_touch ON releases;
CREATE TRIGGER knowledge_releases_touch
AFTER INSERT OR DELETE OR UPDATE OF name, version, notes_md, status
ON releases
FOR EACH ROW EXECUTE FUNCTION knowledge_releases_touch();

CREATE OR REPLACE FUNCTION knowledge_projects_touch()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM knowledge_mark('project', OLD.id, 'delete');
    RETURN OLD;
  END IF;
  PERFORM knowledge_mark('project', NEW.id, CASE WHEN NEW.public_on_roadmap THEN 'upsert' ELSE 'delete' END);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS knowledge_projects_touch ON projects;
CREATE TRIGGER knowledge_projects_touch
AFTER INSERT OR DELETE OR UPDATE OF name, summary, public_on_roadmap
ON projects
FOR EACH ROW EXECUTE FUNCTION knowledge_projects_touch();

CREATE OR REPLACE FUNCTION knowledge_initiatives_touch()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM knowledge_mark('initiative', OLD.id, 'delete');
    RETURN OLD;
  END IF;
  PERFORM knowledge_mark('initiative', NEW.id, CASE WHEN NEW.public_on_roadmap THEN 'upsert' ELSE 'delete' END);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS knowledge_initiatives_touch ON initiatives;
CREATE TRIGGER knowledge_initiatives_touch
AFTER INSERT OR DELETE OR UPDATE OF name, description, public_on_roadmap
ON initiatives
FOR EACH ROW EXECUTE FUNCTION knowledge_initiatives_touch();

CREATE OR REPLACE FUNCTION knowledge_folder_touch()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.restricted IS DISTINCT FROM OLD.restricted THEN
    INSERT INTO knowledge_dirty (source_type, source_id, reason)
    SELECT 'doc', d.id, 'upsert'
    FROM docs d
    WHERE d.folder_id IN (
      WITH RECURSIVE tree AS (
        SELECT NEW.id AS id
        UNION ALL
        SELECT f.id FROM folders f JOIN tree t ON f.parent_id = t.id
      )
      SELECT id FROM tree
    )
    ON CONFLICT (source_type, source_id)
    DO UPDATE SET reason = 'upsert', created_at = now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS knowledge_folder_touch ON folders;
CREATE TRIGGER knowledge_folder_touch
AFTER UPDATE OF restricted
ON folders
FOR EACH ROW EXECUTE FUNCTION knowledge_folder_touch();

DROP INDEX IF EXISTS issues_search_idx;
DROP INDEX IF EXISTS projects_search_idx;
DROP INDEX IF EXISTS initiatives_search_idx;
DROP INDEX IF EXISTS releases_search_idx;

DO $$
BEGIN
  EXECUTE 'CREATE INDEX issues_search_idx ON issues USING bm25 (id, title, description, comment_text) WITH (key_field = ''id'')';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'issues bm25 index skipped: %', SQLERRM;
END $$;

DO $$
BEGIN
  EXECUTE 'CREATE INDEX projects_search_idx ON projects USING bm25 (id, name, summary) WITH (key_field = ''id'')';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'projects bm25 index skipped: %', SQLERRM;
END $$;

DO $$
BEGIN
  EXECUTE 'CREATE INDEX initiatives_search_idx ON initiatives USING bm25 (id, name, description) WITH (key_field = ''id'')';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'initiatives bm25 index skipped: %', SQLERRM;
END $$;

DO $$
BEGIN
  EXECUTE 'CREATE INDEX releases_search_idx ON releases USING bm25 (id, name, version) WITH (key_field = ''id'')';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'releases bm25 index skipped: %', SQLERRM;
END $$;
`;
