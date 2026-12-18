/** Allow /relate … duplicate on the existing issue relation. */
export const migration0029 = `
DO $$
DECLARE
  constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    WHERE rel.relname = 'issue_relations'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%type%'
  LOOP
    EXECUTE format('ALTER TABLE issue_relations DROP CONSTRAINT %I', constraint_name);
  END LOOP;
END $$;

ALTER TABLE issue_relations ADD CONSTRAINT issue_relations_type_check CHECK (type IN ('related', 'blocks', 'duplicate'));
`;
