/** Document role for search and links. Does not require pg_search. */
export const migration0032 = `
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
  doc_kind text;
  seen_docs uuid[] := ARRAY[]::uuid[];
  seen_folders uuid[] := ARRAY[]::uuid[];
BEGIN
  IF p_user IS NULL OR NOT EXISTS (SELECT 1 FROM docs WHERE id = p_doc) THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_user) THEN
    RETURN NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM users WHERE id = p_user AND role = 'admin') THEN
    RETURN 'owner';
  END IF;

  -- Own folder, captured before the ancestor walk so a parent in another folder cannot replace it.
  SELECT folder_id, kind::text
  INTO cur_folder, doc_kind
  FROM docs
  WHERE id = p_doc;

  IF doc_kind IS DISTINCT FROM 'page' AND doc_kind IS DISTINCT FROM 'issue_description' THEN
    RETURN NULL;
  END IF;

  LOOP
    EXIT WHEN cur_doc IS NULL OR cur_doc = ANY (seen_docs);
    seen_docs := array_append(seen_docs, cur_doc);

    SELECT role::text INTO grant_role
    FROM doc_permissions
    WHERE doc_id = cur_doc AND user_id = p_user;
    IF FOUND THEN
      RETURN grant_role;
    END IF;

    SELECT parent_id, restricted
    INTO parent_doc, is_restricted
    FROM docs
    WHERE id = cur_doc;

    IF NOT FOUND THEN
      EXIT;
    END IF;

    IF is_restricted THEN
      RETURN NULL;
    END IF;

    EXIT WHEN parent_doc IS NULL;
    cur_doc := parent_doc;
  END LOOP;

  WHILE cur_folder IS NOT NULL AND NOT (cur_folder = ANY (seen_folders)) LOOP
    seen_folders := array_append(seen_folders, cur_folder);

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
