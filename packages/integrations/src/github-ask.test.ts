import assert from "node:assert/strict";
import test from "node:test";
import { GITHUB_ASK_OFF, GITHUB_ASK_UNCONFIGURED, githubAskMessage } from "./github-ask.js";

test("GitHub /ask stays off until an admin enables it", () => {
  assert.equal(githubAskMessage({ enabled: false, prompt: "why is this stuck", configured: true }), GITHUB_ASK_OFF);
});

test("GitHub /ask does not call a model when no provider is configured", () => {
  assert.equal(githubAskMessage({ enabled: true, prompt: "why is this stuck", configured: false }), GITHUB_ASK_UNCONFIGURED);
  assert.equal(githubAskMessage({ enabled: true, prompt: "  ", configured: true }), "Add a question after /ask.");
  assert.equal(githubAskMessage({ enabled: true, prompt: "why", configured: true }), null);
});
