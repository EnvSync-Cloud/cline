import assert from "node:assert/strict";
import test from "node:test";
import { bootMigrationsEnabled } from "./migrate.js";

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
