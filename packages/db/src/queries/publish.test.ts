import assert from "node:assert/strict";
import test from "node:test";
import { renderDocSnapshot } from "./publish.js";

test("renderDocSnapshot omits related links when none are published", () => {
  const rendered = renderDocSnapshot("Notes", "Hello there.");
  assert.equal(rendered.html.includes("<h2>Related</h2>"), false);
  assert.equal(rendered.mdx.includes("## Related"), false);
  assert.equal(rendered.html.includes("<h1>Notes</h1>"), true);
});

test("renderDocSnapshot escapes related titles and hrefs", () => {
  const rendered = renderDocSnapshot("Notes", "Body", [{ title: "A < B", href: '/p/doc-1"onclick' }]);
  assert.equal(rendered.html.includes("<h2>Related</h2>"), true);
  assert.equal(rendered.html.includes("A &lt; B"), true);
  assert.equal(rendered.html.includes("<script"), false);
  assert.equal(rendered.html.includes('href="/p/doc-1&quot;onclick"'), true);
  assert.match(rendered.mdx, /## Related/);
  assert.match(rendered.mdx, /\[A &lt; B\]\(\/p\/doc-1"onclick\)/);
});
