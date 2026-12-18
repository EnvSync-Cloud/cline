import assert from "node:assert/strict";
import test from "node:test";
import { isForbiddenAgentTool } from "./queries/agent-approvals.js";
import { normalizeDocProperties } from "./view.js";

test("a playbook flag is kept and other property junk is dropped", () => {
  const next = normalizeDocProperties({ date: "2026-12-19", status: "final", context: "kickoff", playbook: true, owner: "Maya" });
  assert.equal(next.playbook, true);
  assert.equal(next.date, "2026-12-19");
  assert.equal("owner" in next, false);
  assert.equal(normalizeDocProperties({ playbook: "yes" }).playbook, false);
});

test("an agent cannot complete, cancel, or reassign an issue", () => {
  assert.equal(isForbiddenAgentTool("complete_issue"), true);
  assert.equal(isForbiddenAgentTool("cancel_issue"), true);
  assert.equal(isForbiddenAgentTool("reassign_issue"), true);
  assert.equal(isForbiddenAgentTool("set_state"), true);
  assert.equal(isForbiddenAgentTool("search_issues"), false);
  assert.equal(isForbiddenAgentTool("search_knowledge"), false);
  assert.equal(isForbiddenAgentTool("propose_link_pr"), false);
});
