export const migration0002 = `
CREATE EXTENSION IF NOT EXISTS pg_search;

CREATE INDEX IF NOT EXISTS docs_search_idx ON docs
USING bm25 (id, title, plain_text)
WITH (key_field = 'id');

CREATE OR REPLACE FUNCTION effective_doc_role(p_doc uuid, p_user uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  grant_role text;
  cur_doc uuid := p_doc;
  cur_folder uuid;
  parent_doc uuid;
  parent_folder uuid;
  is_restricted boolean;
BEGIN
  IF p_user IS NULL OR NOT EXISTS (SELECT 1 FROM docs WHERE id = p_doc) THEN
    RETURN NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM users WHERE id = p_user AND role = 'admin') THEN
    RETURN 'owner';
  END IF;

  LOOP
    SELECT role::text INTO grant_role
    FROM doc_permissions
    WHERE doc_id = cur_doc AND user_id = p_user;
    IF FOUND THEN
      RETURN grant_role;
    END IF;

    SELECT parent_id, folder_id, restricted
    INTO parent_doc, cur_folder, is_restricted
    FROM docs
    WHERE id = cur_doc;

    IF is_restricted THEN
      RETURN NULL;
    END IF;

    EXIT WHEN parent_doc IS NULL;
    cur_doc := parent_doc;
  END LOOP;

  WHILE cur_folder IS NOT NULL LOOP
    SELECT role::text INTO grant_role
    FROM doc_permissions
    WHERE folder_id = cur_folder AND user_id = p_user;
    IF FOUND THEN
      RETURN grant_role;
    END IF;

    SELECT restricted, parent_id
    INTO is_restricted, parent_folder
    FROM folders
    WHERE id = cur_folder;

    IF NOT FOUND THEN
      EXIT;
    END IF;

    IF is_restricted THEN
      RETURN NULL;
    END IF;

    cur_folder := parent_folder;
  END LOOP;

  RETURN 'editor';
END;
$$;
`;
