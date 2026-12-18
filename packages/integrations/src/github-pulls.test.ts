import assert from "node:assert/strict";
import test from "node:test";
import { remotePullFromSearch } from "./github-api.js";

test("a merged search result becomes a merged pull", () => {
  const pull = remotePullFromSearch(
    {
      number: 12,
      title: "Ship reviews",
      state: "closed",
      html_url: "https://github.com/acme/app/pull/12",
      user: { login: "ada" },
      repository_url: "https://api.github.com/repos/acme/app",
      pull_request: { merged_at: "2026-12-01T00:00:00Z" },
    },
    "author",
    "ada",
  );
  assert.equal(pull?.repo, "acme/app");
  assert.equal(pull?.state, "merged");
  assert.deepEqual(pull?.roles, ["author"]);
});

test("a review request records the login as a reviewer", () => {
  const pull = remotePullFromSearch(
    {
      number: 4,
      title: "Draft",
      draft: true,
      state: "open",
      repository_url: "https://api.github.com/repos/acme/app",
      user: { login: "grace" },
    },
    "reviewer",
    "ada",
  );
  assert.equal(pull?.state, "draft");
  assert.deepEqual(pull?.reviewerLogins, ["ada"]);
});
