import assert from "node:assert/strict";
import test from "node:test";
import { takeSuggestions } from "./relation-rank";

const context = {
  sourceType: "doc",
  sourceId: "self",
  linked: [{ targetType: "doc", targetId: "linked" }],
  dismissed: [{ targetType: "issue", targetId: "gone" }],
  limit: 2,
};

test("takeSuggestions drops self, linked, dismissed, and unknown types", () => {
  const kept = takeSuggestions(
    [
      { sourceType: "doc", sourceId: "self", title: "Self" },
      { sourceType: "doc", sourceId: "linked", title: "Linked" },
      { sourceType: "issue", sourceId: "gone", title: "Gone", key: "CLN-1" },
      { sourceType: "initiative", sourceId: "init", title: "Init" },
      { sourceType: "note", sourceId: "nope", title: "Nope" },
      { sourceType: "project", sourceId: "proj", title: "Proj" },
      { sourceType: "release", sourceId: "rel", title: "Rel" },
      { sourceType: "issue", sourceId: "keep", title: "Keep", key: "CLN-2" },
    ],
    context,
  );
  assert.deepEqual(
    kept.map((item) => item.sourceId),
    ["proj", "rel"],
  );
  assert.equal(kept[0]?.href, "/projects/proj");
  assert.equal(kept[1]?.href, "/releases/rel");
});

test("takeSuggestions prefixes an issue key and skips duplicates", () => {
  const kept = takeSuggestions(
    [
      { sourceType: "issue", sourceId: "i", title: "Login", key: "CLN-9", snippet: "reset the token" },
      { sourceType: "issue", sourceId: "i", title: "Login again", key: "CLN-9" },
    ],
    { sourceType: "issue", sourceId: null, linked: [], dismissed: [], limit: 5 },
  );
  assert.equal(kept.length, 1);
  assert.equal(kept[0]?.title, "CLN-9 Login");
  assert.equal(kept[0]?.href, "/issues/CLN-9");
  assert.equal(kept[0]?.snippet, "reset the token");
});
