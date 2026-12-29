// PGlite has no pg_search. @cline/integrations lists the same dev dependency so both packages resolve one Drizzle build.
import assert from "node:assert/strict";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import type { RbacRole } from "@cline/config";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { migration0002 } from "../sql/0002_search.js";
import { migration0032 } from "../sql/0032_effective_doc_role.js";
import { roleFromMemory } from "./doc-role.js";
import { docBodySql, docPrefixSql, issueLexicalSql } from "./search-sql.js";
import type { DocRecord, FolderRecord } from "../view.js";

const dialect = new PgDialect();
const MEMBER = "00000000-0000-4000-8000-0000000000aa";
const ADMIN = "00000000-0000-4000-8000-0000000000ad";
const STRANGER = "00000000-0000-4000-8000-0000000000ff";
const OPEN = "10000000-0000-4000-8000-000000000001";
const RESTRICTED = "10000000-0000-4000-8000-000000000002";
const NESTED = "10000000-0000-4000-8000-000000000003";
const GRANTED_FOLDER = "10000000-0000-4000-8000-000000000004";
const ENG = "30000000-0000-4000-8000-0000000000e1";

const PARENT_OPEN = "20000000-0000-4000-8000-000000000001";
const CHILD_HIDDEN = "20000000-0000-4000-8000-000000000002";
const PARENT_RESTRICTED = "20000000-0000-4000-8000-000000000003";
const CHILD_VISIBLE = "20000000-0000-4000-8000-000000000004";
const GRANTED_DOC = "20000000-0000-4000-8000-000000000005";
const NESTED_DOC = "20000000-0000-4000-8000-000000000006";
const ANCESTOR = "20000000-0000-4000-8000-000000000008";
const CHILD_OF_GRANT = "20000000-0000-4000-8000-000000000009";
const FOLDER_GRANT_DOC = "20000000-0000-4000-8000-000000000010";
const TABBED = "20000000-0000-4000-8000-000000000011";
const CYCLE_A = "20000000-0000-4000-8000-000000000012";
const CYCLE_B = "20000000-0000-4000-8000-000000000013";
const OTHER_KIND = "20000000-0000-4000-8000-000000000014";
const DESCRIPTION = "20000000-0000-4000-8000-000000000015";

const properties: DocRecord["properties"] = { date: null, attendeeIds: [], status: "", context: "", playbook: false };

type Grant = { docId: string | null; folderId: string | null; role: RbacRole };

function folder(id: string, name: string, restricted: boolean, parentId: string | null = null): FolderRecord {
  return { id, parentId, name, icon: null, rank: "a0", visibility: "internal", restricted, updatedAt: "2026-12-29T00:00:00.000Z" };
}

function doc(id: string, title: string, folderId: string, parentId: string | null, plainText = "", kind: DocRecord["kind"] = "page"): DocRecord {
  return {
    id,
    title,
    updatedAt: "2026-12-29T00:00:00.000Z",
    visibility: "internal",
    kind,
    folderId,
    parentId,
    rank: "a0",
    restricted: false,
    plainText,
    icon: null,
    teamId: null,
    projectId: null,
    ownerId: null,
    properties,
  };
}

const folders = [
  folder(OPEN, "Open", false),
  folder(RESTRICTED, "Restricted", true),
  folder(NESTED, "Nested", false, RESTRICTED),
  folder(GRANTED_FOLDER, "Granted folder", true),
];

const docs = [
  doc(PARENT_OPEN, "Parent open", OPEN, null),
  doc(CHILD_HIDDEN, "Hidden child note", RESTRICTED, PARENT_OPEN, "secret restricted body"),
  doc(PARENT_RESTRICTED, "Parent restricted note", RESTRICTED, null),
  doc(CHILD_VISIBLE, "Visible child note", OPEN, PARENT_RESTRICTED, "secret open body"),
  doc(GRANTED_DOC, "Granted note", RESTRICTED, null),
  doc(NESTED_DOC, "Nested denied note", NESTED, null),
  doc(ANCESTOR, "Ancestor note", OPEN, null),
  doc(CHILD_OF_GRANT, "Child of grant note", OPEN, ANCESTOR),
  doc(FOLDER_GRANT_DOC, "Folder grant note", GRANTED_FOLDER, null),
  doc(TABBED, "My\tPRD 32", OPEN, null),
  doc(CYCLE_A, "Cycle A", OPEN, CYCLE_B),
  doc(CYCLE_B, "Cycle B", OPEN, CYCLE_A),
  doc(DESCRIPTION, "Description note", OPEN, null, "", "issue_description"),
];

const grants: Grant[] = [
  { docId: GRANTED_DOC, folderId: null, role: "editor" },
  { docId: ANCESTOR, folderId: null, role: "viewer" },
  { docId: null, folderId: GRANTED_FOLDER, role: "commenter" },
];

const docById = new Map(docs.map((row) => [row.id, row]));
const folderById = new Map(folders.map((row) => [row.id, row]));

function memoryRole(docId: string, isAdmin = false): RbacRole | null {
  return roleFromMemory(docId, isAdmin, docById, folderById, grants);
}

const SCHEMA = `
create table users (
  id uuid primary key,
  role text not null
);
create table folders (
  id uuid primary key,
  parent_id uuid,
  name text not null,
  restricted boolean not null default false
);
create table docs (
  id uuid primary key,
  kind text not null default 'page',
  folder_id uuid,
  parent_id uuid,
  title text not null default '',
  plain_text text not null default '',
  restricted boolean not null default false,
  updated_at timestamptz not null default now()
);
create table doc_permissions (
  id uuid primary key,
  folder_id uuid,
  doc_id uuid,
  user_id uuid not null,
  role text not null
);
create table teams (
  id uuid primary key,
  key text,
  archived_at timestamptz,
  visibility text,
  parent_team_id uuid
);
create table team_members (
  team_id uuid not null,
  user_id uuid not null
);
create table workflow_states (
  id uuid primary key,
  name text not null
);
create table issues (
  id uuid primary key,
  title text not null,
  number integer not null,
  team_number integer,
  state text,
  priority text,
  description text,
  comment_text text,
  trashed_at timestamptz,
  team_id uuid,
  workflow_state_id uuid,
  updated_at timestamptz not null default now()
);
`;

async function queryIds(db: PGlite, statement: SQL): Promise<string[]> {
  const compiled = dialect.sqlToQuery(statement);
  const result = await db.query<{ id: string }>(compiled.sql, compiled.params);
  return result.rows.map((row) => row.id);
}

async function sqlRole(db: PGlite, docId: string, userId: string): Promise<string | null> {
  const result = await db.query<{ role: string | null }>("select effective_doc_role($1::uuid, $2::uuid) as role", [docId, userId]);
  return result.rows[0]?.role ?? null;
}

const ready = (async () => {
  const db = new PGlite();
  await assert.rejects(db.exec(migration0002), /pg_search|extension/i);
  await db.exec(SCHEMA);
  await db.exec(migration0032);
  await db.exec(migration0032);
  await db.query("insert into users (id, role) values ($1, 'member'), ($2, 'admin')", [MEMBER, ADMIN]);
  for (const row of folders) {
    await db.query("insert into folders (id, parent_id, name, restricted) values ($1, $2, $3, $4)", [row.id, row.parentId, row.name, row.restricted]);
  }
  for (const row of docs) {
    await db.query(
      "insert into docs (id, kind, folder_id, parent_id, title, plain_text, restricted) values ($1, $2, $3, $4, $5, $6, false)",
      [row.id, row.kind, row.folderId, row.parentId, row.title, row.plainText],
    );
  }
  await db.query("insert into docs (id, kind, folder_id, title, plain_text) values ($1, 'other', $2, 'Other kind', '')", [OTHER_KIND, OPEN]);
  let permission = 1;
  for (const grant of grants) {
    const id = `40000000-0000-4000-8000-${String(permission).padStart(12, "0")}`;
    permission += 1;
    await db.query("insert into doc_permissions (id, folder_id, doc_id, user_id, role) values ($1, $2, $3, $4, $5)", [
      id,
      grant.folderId,
      grant.docId,
      MEMBER,
      grant.role,
    ]);
  }
  await db.query("insert into teams (id, key, visibility) values ($1, 'ENG', 'public')", [ENG]);
  await db.query(
    "insert into issues (id, title, number, team_number, team_id, updated_at) values ($1, 'Fix login', 1, 1, $2, '2020-01-01')",
    ["50000000-0000-4000-8000-000000000001", ENG],
  );
  for (let index = 0; index < 40; index += 1) {
    const number = 200 + index;
    await db.query("insert into issues (id, title, number, updated_at) values ($1, $2, $3, '2026-01-01')", [
      `51000000-0000-4000-8000-${String(number).padStart(12, "0")}`,
      `Engineering proposal ${index}`,
      number,
    ]);
  }
  await db.query("insert into issues (id, title, number, updated_at) values ($1, 'edge max', 2147483647, '2026-01-01')", [
    "50000000-0000-4000-8000-0000000000e4",
  ]);
  await db.query("insert into issues (id, title, number, updated_at) values ($1, '99999999999 widgets', 42, '2026-01-01')", [
    "50000000-0000-4000-8000-0000000000e5",
  ]);
  return db;
})();

test("search role matches the page when a doc folder differs from its parent", { timeout: 30_000 }, async () => {
  const db = await ready;
  const checked = [
    PARENT_OPEN,
    CHILD_HIDDEN,
    PARENT_RESTRICTED,
    CHILD_VISIBLE,
    GRANTED_DOC,
    NESTED_DOC,
    ANCESTOR,
    CHILD_OF_GRANT,
    FOLDER_GRANT_DOC,
    CYCLE_A,
    DESCRIPTION,
  ];
  for (const id of checked) {
    assert.equal(await sqlRole(db, id, MEMBER), memoryRole(id), id);
    assert.equal(await sqlRole(db, id, ADMIN), memoryRole(id, true), `${id} admin`);
  }
  assert.equal(await sqlRole(db, CHILD_HIDDEN, MEMBER), null);
  assert.equal(await sqlRole(db, CHILD_VISIBLE, MEMBER), "editor");
  assert.equal(await sqlRole(db, NESTED_DOC, MEMBER), null);
  assert.equal(await sqlRole(db, FOLDER_GRANT_DOC, MEMBER), "commenter");
  assert.equal(await sqlRole(db, CHILD_OF_GRANT, MEMBER), "viewer");
  assert.equal(await sqlRole(db, OTHER_KIND, MEMBER), null);
  assert.equal(await sqlRole(db, CHILD_VISIBLE, STRANGER), null);
  assert.equal(memoryRole(CHILD_HIDDEN), null);
  assert.equal(memoryRole(CHILD_VISIBLE), "editor");

  const notes = await queryIds(db, docPrefixSql(MEMBER, "note"));
  assert.equal(notes.includes(CHILD_HIDDEN), false);
  assert.equal(notes.includes(PARENT_RESTRICTED), false);
  assert.equal(notes.includes(NESTED_DOC), false);
  assert.equal(notes.includes(CHILD_VISIBLE), true);
  assert.equal(notes.includes(GRANTED_DOC), true);
  assert.equal(notes.includes(FOLDER_GRANT_DOC), true);
  assert.deepEqual(await queryIds(db, docPrefixSql(MEMBER, "Hidden")), []);
  assert.deepEqual(await queryIds(db, docPrefixSql(MEMBER, "Visible")), [CHILD_VISIBLE]);
  assert.deepEqual(await queryIds(db, docPrefixSql(ADMIN, "Hidden")), [CHILD_HIDDEN]);
});

test("doc title and body search still run when pg_search is absent", { timeout: 30_000 }, async () => {
  const db = await ready;
  const body = await queryIds(db, docBodySql(MEMBER, "secret"));
  assert.equal(body.includes(CHILD_VISIBLE), true);
  assert.equal(body.includes(CHILD_HIDDEN), false);
  const prefix = await queryIds(db, docPrefixSql(MEMBER, "Visible"));
  assert.deepEqual(prefix, [CHILD_VISIBLE]);
});

test("a tab in a title still matches a later word", { timeout: 30_000 }, async () => {
  const db = await ready;
  const raw = await db.query<{ id: string }>("select id from docs where title ilike $1", ["% PRD 3%"]);
  assert.equal(raw.rows.length, 0);
  assert.deepEqual(await queryIds(db, docPrefixSql(MEMBER, "PRD 3")), [TABBED]);
});

test("a key prefix survives forty title matches", { timeout: 30_000 }, async () => {
  const db = await ready;
  const ids = await queryIds(db, issueLexicalSql(MEMBER, "ENG"));
  assert.equal(ids.length, 40);
  assert.equal(ids.includes("50000000-0000-4000-8000-000000000001"), true);
  assert.equal(ids.includes("51000000-0000-4000-8000-000000000200"), false);
});

test("issue numbers above int4 do not abort lexical search", { timeout: 30_000 }, async () => {
  const db = await ready;
  const max = await queryIds(db, issueLexicalSql(MEMBER, "2147483647"));
  assert.equal(max.includes("50000000-0000-4000-8000-0000000000e4"), true);
  const wide = await queryIds(db, issueLexicalSql(MEMBER, "99999999999"));
  assert.equal(wide.includes("50000000-0000-4000-8000-0000000000e5"), true);
  await queryIds(db, issueLexicalSql(MEMBER, "CLN-99999999999"));
  await queryIds(db, issueLexicalSql(MEMBER, "2147483648"));
});
