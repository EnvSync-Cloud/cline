import assert from "node:assert/strict";
import test from "node:test";
import { classifyDeployEnvironment, currentReleaseEnvironment, inferReleaseEnvironment } from "./release-tree.js";

test("named environments win over workflow category", () => {
  assert.equal(inferReleaseEnvironment("Deploy to production"), "prod");
  assert.equal(inferReleaseEnvironment("staging gate"), "staging");
  assert.equal(inferReleaseEnvironment("development"), "dev");
  assert.equal(classifyDeployEnvironment({ stateName: "Ready for prod", category: "started", scriptName: "Deploy" }), "prod");
});

test("workflow_stage is not an environment", () => {
  assert.equal(inferReleaseEnvironment("workflow_stage"), null);
  assert.equal(classifyDeployEnvironment({ category: "started", scriptName: "Release script" }), "staging");
  assert.equal(classifyDeployEnvironment({ category: "completed" }), "prod");
  assert.equal(classifyDeployEnvironment({ stdout: "shipped to dev" }), "dev");
});

test("current environment is the furthest successful stage", () => {
  assert.equal(currentReleaseEnvironment([]), null);
  assert.equal(
    currentReleaseEnvironment([
      { environment: "dev", status: "succeeded" },
      { environment: "staging", status: "failed" },
      { environment: "prod", status: "succeeded" },
    ]),
    "prod",
  );
  assert.equal(
    currentReleaseEnvironment([
      { environment: "prod", status: "failed" },
      { environment: "dev", status: "succeeded" },
    ]),
    "dev",
  );
});
