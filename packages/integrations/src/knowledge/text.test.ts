import assert from "node:assert/strict";
import test from "node:test";
import type { KnowledgeDocument } from "@cline/db";
import { assertLocalEmbedUrl, chunkText, planSource, visibleKnowledgeHits, type RetrievedKnowledgeHit } from "./text.js";

function doc(patch: Partial<KnowledgeDocument> = {}): KnowledgeDocument {
  return {
    sourceType: "doc",
    sourceId: "doc-1",
    title: "Notes",
    body: "The trust boundary.",
    comments: "",
    visibility: "internal",
    restricted: false,
    publicOnRoadmap: false,
    trashed: false,
    released: false,
    teamId: null,
    projectId: null,
    updatedAt: "2026-12-01T00:00:00.000Z",
    deleted: false,
    ...patch,
  };
}

const options = { includeComments: false, includeRestricted: false };

test("chunkText keeps a short note whole and splits a long one", () => {
  assert.deepEqual(chunkText("hello"), ["hello"]);
  assert.deepEqual(chunkText(""), []);
  const parts = chunkText(`${"a".repeat(1000)}\n\n${"b".repeat(1000)}`, 1200, 100);
  assert.equal(parts.length, 2);
  assert.ok(parts[0]?.startsWith("a"));
  assert.ok(parts[1]?.includes("b"));
});

test("a restricted document is left out unless an admin opts in", () => {
  const restricted = doc({ restricted: true, visibility: "public" });
  assert.deepEqual(planSource(restricted, options), { remove: true });
  const opted = planSource(restricted, { ...options, includeRestricted: true });
  assert.equal(opted.remove, false);
  if (!opted.remove) {
    assert.deepEqual(opted.namespaces, ["workspace"]);
  }
});

test("a published document is copied into the public namespace", () => {
  const planned = planSource(doc({ visibility: "public" }), options);
  assert.equal(planned.remove, false);
  if (!planned.remove) assert.deepEqual(planned.namespaces, ["workspace", "public"]);
});

test("issue comments are embedded only when the admin turns them on", () => {
  const issue = doc({ sourceType: "issue", body: "Summary", comments: "secret thread" });
  const hidden = planSource(issue, options);
  const shown = planSource(issue, { ...options, includeComments: true });
  assert.equal(hidden.remove, false);
  assert.equal(shown.remove, false);
  if (!hidden.remove && !shown.remove) {
    assert.equal(hidden.text.includes("secret thread"), false);
    assert.equal(shown.text.includes("secret thread"), true);
  }
});

test("visibleKnowledgeHits drops a document the caller cannot open", () => {
  const hits: RetrievedKnowledgeHit[] = [
    { sourceType: "doc", sourceId: "secret", title: "Secret", text: "nope", score: 1 },
    { sourceType: "doc", sourceId: "open", title: "Open", text: "yes", score: 0.5 },
    { sourceType: "issue", sourceId: "gone", title: "Gone", text: "trash", score: 0.4 },
    { sourceType: "issue", sourceId: "live", title: "Live", text: "ok", score: 0.3 },
  ];
  const kept = visibleKnowledgeHits(hits, new Set(["open"]), new Set(["live"]));
  assert.deepEqual(kept.map((hit) => hit.sourceId), ["open", "live"]);
});

test("index:local refuses a cloud embedding host", () => {
  assert.doesNotThrow(() => assertLocalEmbedUrl("http://127.0.0.1:11434/v1"));
  assert.throws(() => assertLocalEmbedUrl("https://api.openai.com/v1"), /loopback/);
});
