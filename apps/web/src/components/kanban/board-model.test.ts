import assert from "node:assert/strict";
import test from "node:test";
import { columnInSlice, createdLabel, dueTone } from "./board-model";

test("issue slices map onto the existing workflow buckets", () => {
  assert.equal(columnInSlice("Backlog", "all"), true);
  assert.equal(columnInSlice("Done", "all"), true);
  assert.equal(columnInSlice("Backlog", "backlog"), true);
  assert.equal(columnInSlice("Todo", "backlog"), false);
  assert.equal(columnInSlice("Todo", "active"), true);
  assert.equal(columnInSlice("In Progress", "active"), true);
  assert.equal(columnInSlice("Done", "active"), false);
  assert.equal(columnInSlice("Backlog", "active"), false);
});

test("due tone is overdue, soon within a week, or later", () => {
  const now = new Date(2026, 11, 3, 12, 0, 0);
  assert.equal(dueTone(null, now), "none");
  assert.equal(dueTone("2026-12-01", now), "overdue");
  assert.equal(dueTone("2026-12-03", now), "soon");
  assert.equal(dueTone("2026-12-09", now), "soon");
  assert.equal(dueTone("2026-12-20", now), "later");
});

test("created label is month and day", () => {
  assert.equal(createdLabel(new Date(2026, 11, 3)), "Dec 3");
  assert.equal(createdLabel("2026-01-09"), "Jan 9");
  assert.equal(createdLabel("not-a-date"), "");
});
