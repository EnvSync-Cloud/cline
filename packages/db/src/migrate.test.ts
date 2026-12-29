import assert from "node:assert/strict";
import test from "node:test";
import { bootMigrationsEnabled, migrationIds, pendingMigrationIds } from "./migrate.js";
import { migration0002 } from "./sql/0002_search.js";
import { migration0032 } from "./sql/0032_effective_doc_role.js";

test("boot migrations stay off unless RUN_MIGRATIONS_ON_BOOT is truthy", () => {
  assert.equal(bootMigrationsEnabled({}), false);
  assert.equal(bootMigrationsEnabled({ RUN_MIGRATIONS_ON_BOOT: "" }), false);
  assert.equal(bootMigrationsEnabled({ RUN_MIGRATIONS_ON_BOOT: "false" }), false);
  assert.equal(bootMigrationsEnabled({ RUN_MIGRATIONS_ON_BOOT: "0" }), false);
  assert.equal(bootMigrationsEnabled({ RUN_MIGRATIONS_ON_BOOT: "true" }), true);
  assert.equal(bootMigrationsEnabled({ RUN_MIGRATIONS_ON_BOOT: "1" }), true);
  assert.equal(bootMigrationsEnabled({ RUN_MIGRATIONS_ON_BOOT: " YES " }), true);
  assert.equal(bootMigrationsEnabled({ RUN_MIGRATIONS_ON_BOOT: "on" }), true);
});

test("document role is its own migration and still applies when search was skipped", () => {
  const ids = migrationIds();
  assert.equal(ids[0], "0001_init");
  assert.equal(ids.at(-1), "0032_effective_doc_role");
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.indexOf("0001_init") < ids.indexOf("0032_effective_doc_role"));
  assert.equal(ids.includes("0002_search"), true);

  const upgraded = ids.filter((id) => id !== "0032_effective_doc_role");
  assert.deepEqual(pendingMigrationIds(upgraded), ["0032_effective_doc_role"]);

  const freshWithoutSearch = pendingMigrationIds([], { skipSearch: true });
  assert.equal(freshWithoutSearch.includes("0002_search"), false);
  assert.equal(freshWithoutSearch[0], "0001_init");
  assert.equal(freshWithoutSearch.at(-1), "0032_effective_doc_role");

  assert.equal(migration0002.includes("effective_doc_role"), false);
  assert.match(migration0002, /pg_search/);
  assert.equal(migration0032.includes("pg_search"), false);
  assert.match(migration0032, /CREATE OR REPLACE FUNCTION effective_doc_role/);
  const folderSelect = migration0032.indexOf("SELECT folder_id, kind::text");
  const loop = migration0032.indexOf("LOOP");
  assert.ok(folderSelect > 0 && folderSelect < loop);
  assert.equal(migration0032.includes("SELECT parent_id, folder_id"), false);
});
