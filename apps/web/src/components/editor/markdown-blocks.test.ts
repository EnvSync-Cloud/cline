import assert from "node:assert/strict";
import test from "node:test";
import { looksLikeImportedMarkdown, parseMarkdownBlocks } from "./markdown-blocks.ts";

const source = `* **Status:** Draft

## Current as of 30 Nov 2026

The feature pages have not been rewritten.

* Boards: work stays on [miniKMS Development](/projects/8a85cd83-f576-4cfa-b4ce-8f6c377a3c08).
* Still open: backup ([DEV-54](/issues/DEV-54)).

\`\`\`ts
const ready = true;
\`\`\`
`;

test("imported markdown is more than one paragraph", () => {
  assert.equal(looksLikeImportedMarkdown(source), true);
  assert.equal(looksLikeImportedMarkdown("Just a sentence."), false);
});

test("markdown becomes separate blocks", () => {
  const blocks = parseMarkdownBlocks(source);
  assert.equal(blocks[0]?.kind, "list");
  assert.equal(blocks[1]?.kind, "paragraph");
  if (blocks[1]?.kind === "paragraph") {
    assert.equal(blocks[1].type, "h2");
    assert.equal(blocks[1].inlines[0]?.text, "Current as of 30 Nov 2026");
  }
  const linked = blocks.find((block) => block.kind === "list" && block.inlines.some((run) => run.link === "/issues/DEV-54"));
  assert.ok(linked);
  assert.equal(blocks.at(-1)?.kind, "code");
});
