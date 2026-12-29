import assert from "node:assert/strict";
import test from "node:test";
import { renderDocumentHtml, renderMarkdownHtml } from "./markdown-html.js";
import { replaceDocumentPlainText, snapshotMarkdownBlocks } from "./yjs-text.js";

const source = `# PRD 00 – Index & how to read

See [docs.envsync.cloud](https://docs.envsync.cloud) and \`env\`.

- Parent
  - Child item

> A quoted line

| Field | Value |
| --- | --- |
| Name | EnvSync |

\`\`\`ts
const ready = true;
\`\`\`
`;

test("GFM markdown renders tables, links, code, headings, and nested lists", () => {
  const html = renderMarkdownHtml(source);
  assert.match(html, /<h1>PRD 00/);
  assert.match(html, /<a href="https:\/\/docs\.envsync\.cloud">docs\.envsync\.cloud<\/a>/);
  assert.match(html, /<code>env<\/code>/);
  assert.match(html, /<ul><li>Parent<ul><li>Child item<\/li><\/ul><\/li><\/ul>/);
  assert.match(html, /<blockquote><p>A quoted line<\/p><\/blockquote>/);
  assert.match(html, /<table><thead><tr><th>Field<\/th><th>Value<\/th><\/tr><\/thead><tbody><tr><td>Name<\/td><td>EnvSync<\/td><\/tr><\/tbody><\/table>/);
  assert.match(html, /<pre><code class="language-ts">const ready = true;<\/code><\/pre>/);
  assert.equal(html.includes("| Field |"), false);
  assert.equal(html.includes("](https://docs.envsync.cloud)"), false);
  assert.equal(html.includes("`env`"), false);
});

test("a raw-markdown snapshot paints as formatted HTML, and a rich snapshot keeps structure", () => {
  const rawHtml = renderDocumentHtml(
    [
      { kind: "paragraph", type: "text", inlines: [{ text: source }] },
    ],
    source,
  );
  assert.match(rawHtml, /<table>/);
  assert.match(rawHtml, /<a href="https:\/\/docs\.envsync\.cloud">/);
  assert.equal(rawHtml.includes("| Field |"), false);

  const state = replaceDocumentPlainText(null, source);
  const blocks = snapshotMarkdownBlocks(state);
  assert.ok(blocks);
  assert.equal(blocks.some((block) => block.kind === "table"), true);
  assert.equal(
    blocks.some((block) => block.kind === "paragraph" && block.inlines.some((run) => run.link === "https://docs.envsync.cloud" && run.code !== true)),
    true,
  );
  assert.equal(blocks.some((block) => block.kind === "paragraph" && block.type === "h1"), true);
  assert.equal(blocks.some((block) => block.kind === "list" && block.depth === 1 && block.inlines[0]?.text === "Child item"), true);
  const html = renderDocumentHtml(blocks, "");
  assert.match(html, /<th>Field<\/th>/);
  assert.match(html, /<code>env<\/code>/);
  assert.equal(html.includes("| Field |"), false);
});

test("italic and bold share a paragraph with inline code", () => {
  const html = renderMarkdownHtml("A *slanted* word, **bold**, and `code`.");
  assert.match(html, /<em>slanted<\/em>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<code>code<\/code>/);
});
