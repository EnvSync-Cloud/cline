import assert from "node:assert/strict";
import test from "node:test";
import { GITHUB_COMMAND_MARKER } from "@cline/config/constants";
import { isBotCommandReply, parseGithubCommand } from "./github-commands.js";

test("parseGithubCommand reads /link, a Cline URL, and the other commands", () => {
  assert.deepEqual(parseGithubCommand("/link CLN-1"), { name: "link", ref: "CLN-1" });
  assert.deepEqual(parseGithubCommand("/link https://cline.example/issues/CLN-9"), { name: "link", ref: "CLN-9" });
  assert.deepEqual(parseGithubCommand("/unlink cln-4"), { name: "unlink", ref: "cln-4" });
  assert.deepEqual(parseGithubCommand("/status"), { name: "status" });
  assert.deepEqual(parseGithubCommand("/release 1.4"), { name: "release", version: "1.4" });
  assert.deepEqual(parseGithubCommand("/relate CLN-9 blocks"), { name: "relate", ref: "CLN-9", relation: "blocks" });
  assert.deepEqual(parseGithubCommand("/relate CLN-9 blocked by"), { name: "relate", ref: "CLN-9", relation: "blocked_by" });
  assert.deepEqual(parseGithubCommand("/relate CLN-9 duplicate"), { name: "relate", ref: "CLN-9", relation: "duplicate" });
  assert.deepEqual(parseGithubCommand("/docs"), { name: "docs" });
  assert.deepEqual(parseGithubCommand("/ask why is this stuck\nmore"), { name: "ask", prompt: "why is this stuck\nmore" });
  assert.equal(parseGithubCommand("Fixes CLN-123")?.name, undefined);
  assert.equal(parseGithubCommand("/nope")?.name, "usage");
});

test("a bot reply is not a command, so /link cannot run again", () => {
  const reply = `${GITHUB_COMMAND_MARKER}\nLinked CLN-1.`;
  assert.equal(isBotCommandReply(reply), true);
  assert.equal(parseGithubCommand(reply), null);
  assert.equal(parseGithubCommand("<!-- cline-link:CLN-1 -->\nLinked to Cline task CLN-1"), null);
});
