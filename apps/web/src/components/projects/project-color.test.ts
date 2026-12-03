import assert from "node:assert/strict";
import test from "node:test";
import { isPaletteAccent, projectAccent } from "./project-color";

test("a chosen project color or icon wins over the palette", () => {
  assert.equal(projectAccent("p1", "#2d9cdb", null), "#2d9cdb");
  assert.equal(projectAccent("p1", "#5e6ad2", "🚀"), "#5e6ad2");
  assert.equal(projectAccent("p1", "#BB87FC", "icon:box"), "#BB87FC");
});

test("default indigo cubes get a stable color from the project id", () => {
  const first = projectAccent("project-alpha", "#5e6ad2", null);
  assert.equal(first, projectAccent("project-alpha", null, ""));
  assert.equal(isPaletteAccent(first), true);
  assert.notEqual(first, "#5e6ad2");
  assert.equal(projectAccent("project-alpha", "#5E6AD2", null), first);
});
