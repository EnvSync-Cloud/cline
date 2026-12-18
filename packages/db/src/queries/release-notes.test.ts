import assert from "node:assert/strict";
import test from "node:test";
import { changelogBlocks, draftReleaseNotes, releaseGateFrom } from "./release-notes.js";

test("draftReleaseNotes groups labels and keeps the key and pull request URL", () => {
  const notes = draftReleaseNotes([
    { key: "CLN-2", title: "Persist selection", labels: ["Bug"], prs: [{ title: "Keep focus", externalId: "48", url: "https://github.com/acme/cline/pull/48" }] },
    { key: "CLN-3", title: "Ship changelog", labels: [], prs: [] },
    { key: "CLN-4", title: "Rename the rail", labels: ["refactor"], prs: [] },
  ]);
  assert.match(notes, /## Added\n\n- CLN-3 Ship changelog/);
  assert.match(notes, /## Fixed\n\n- CLN-2 Persist selection \(\[Keep focus\]\(https:\/\/github.com\/acme\/cline\/pull\/48\)\)/);
  assert.match(notes, /## Changed\n\n- CLN-4 Rename the rail/);
  assert.equal(notes.includes("internal comment"), false);
});

test("releaseGateFrom blocks open issues and unmerged pull requests", () => {
  const issues = [
    { id: "i1", key: "CLN-2", title: "One", state: "In Progress", waived: false, trashed: false },
    { id: "i2", key: "CLN-3", title: "Two", state: "Done", waived: false, trashed: false },
  ];
  const pulls = [
    { id: "p1", issueId: "i2", title: "Open me", state: "open", url: "https://example.com/1", externalId: "1", waived: false },
    { id: "p2", issueId: "i2", title: "Closed me", state: "closed", url: null, externalId: "2", waived: false },
  ];
  const blocked = releaseGateFrom(issues, pulls);
  assert.equal(blocked.ready, false);
  assert.equal(blocked.blockers.some((item) => item.id === "i1"), true);
  assert.equal(blocked.blockers.some((item) => item.id === "p1"), true);
  assert.equal(blocked.blockers.some((item) => item.id === "p2"), true);

  const ready = releaseGateFrom(
    [
      { ...issues[0], state: "Done", waived: false },
      issues[1],
    ],
    [
      { ...pulls[0], state: "merged" },
      { ...pulls[1], waived: true },
    ],
  );
  assert.equal(ready.ready, true);
  assert.deepEqual(ready.blockers, []);
});

test("an empty release is not ready and a waived issue does not block", () => {
  assert.equal(releaseGateFrom([], []).ready, false);
  const waived = releaseGateFrom([{ id: "i", key: "CLN-9", title: "Skip", state: "Todo", waived: true, trashed: false }], []);
  assert.equal(waived.ready, true);
});

test("changelog blocks drop unsafe link targets", () => {
  const blocks = changelogBlocks("## Fixed\n\n- CLN-2 <script> ([x](javascript:alert(1)))\n");
  assert.equal(blocks[0]?.type, "heading");
  const item = blocks.find((block) => block.type === "item");
  assert.equal(item?.type === "item" ? item.href : "missing", null);
  assert.equal(JSON.stringify(blocks).includes("javascript:"), false);
});
