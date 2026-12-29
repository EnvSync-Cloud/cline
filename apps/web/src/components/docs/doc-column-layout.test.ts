import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DOC_COLUMN_LANE_CLASS,
  DOC_COLUMN_MAX,
  DOC_COLUMN_READING_CLASS,
  DOC_LANE_CLASS,
  DOC_LANE_OUTER,
  DOC_LANE_RESERVE,
  DOC_PAD_X,
  DOC_READING_OUTER,
  DOC_ROW_LANE_CLASS,
  DOC_ROW_READING_CLASS,
  DOC_TABLE_CLASS,
  DOC_TABLE_FRAME_CLASS,
  docChromeFrames,
  docColumnClass,
  docRowClass,
  hasMarginLane,
} from "./doc-column-layout";

const open = { blockId: "a", resolved: false };
const closed = { blockId: "b", resolved: true };

test("an empty margin keeps a centered reading column", () => {
  assert.equal(hasMarginLane({ threads: [], active: null, draft: null }), false);
  assert.equal(hasMarginLane({ threads: [closed], active: null, draft: null }), false);
  assert.equal(docRowClass(false), DOC_ROW_READING_CLASS);
  assert.equal(docColumnClass(false), DOC_COLUMN_READING_CLASS);
  assert.match(DOC_ROW_READING_CLASS, /max-w-\[768px\]/);
  assert.doesNotMatch(DOC_ROW_READING_CLASS, /1072/);
  assert.match(DOC_COLUMN_READING_CLASS, /max-w-\[704px\]/);
  assert.doesNotMatch(DOC_COLUMN_READING_CLASS, /mr-\[304px\]/);
  assert.equal(DOC_READING_OUTER - DOC_PAD_X * 2, DOC_COLUMN_MAX);
});

test("visible threads or a draft reserve the margin lane", () => {
  assert.equal(hasMarginLane({ threads: [open], active: null, draft: null }), true);
  assert.equal(hasMarginLane({ threads: [closed], active: "b", draft: null }), true);
  assert.equal(hasMarginLane({ threads: [], active: null, draft: { blockId: "draft" } }), true);
  assert.equal(docRowClass(true), DOC_ROW_LANE_CLASS);
  assert.equal(docColumnClass(true), DOC_COLUMN_LANE_CLASS);
  assert.match(DOC_ROW_LANE_CLASS, /max-w-\[1072px\]/);
  assert.match(DOC_COLUMN_LANE_CLASS, /max-w-\[704px\]/);
  assert.match(DOC_COLUMN_LANE_CLASS, /doc-column/);
  assert.match(DOC_LANE_CLASS, /doc-lane/);
  assert.equal(DOC_LANE_OUTER - DOC_PAD_X * 2, DOC_COLUMN_MAX + DOC_LANE_RESERVE);
});

test("the page shell does not cap the comment row at 748px", () => {
  const chrome = readFileSync(new URL("./doc-chrome.tsx", import.meta.url), "utf8");
  assert.equal(chrome.includes("max-w-[748px]"), false);
  assert.match(chrome, /DOC_FRAME_CLASS/);
  const margin = readFileSync(new URL("./doc-margin-comments.tsx", import.meta.url), "utf8");
  assert.match(margin, /hasMarginLane/);
  assert.match(margin, /docRowClass/);
  assert.match(margin, /docColumnClass/);
  assert.doesNotMatch(margin, /lg:mr-\[304px\]/);
});

test("outline and properties stay off the column from 1280px to 1728px", () => {
  for (const chromeWidth of [1280, 1440, 1536, 1600, 1728]) {
    for (const lane of [false, true]) {
      const frames = docChromeFrames(chromeWidth, lane);
      assert.ok(frames.outline.right <= frames.column.left, `outline overlaps the column at ${chromeWidth} lane=${lane}`);
      assert.ok(frames.column.right <= frames.properties.left, `column overlaps properties at ${chromeWidth} lane=${lane}`);
      assert.ok(frames.column.width >= 444, `column is crushed at ${chromeWidth} lane=${lane} (${frames.column.width}px)`);
      if (frames.laneBox) {
        assert.ok(frames.laneBox.left >= frames.column.right, `lane overlaps the column at ${chromeWidth}`);
      }
    }
  }
  const wide = docChromeFrames(DOC_LANE_OUTER + 280, true);
  assert.equal(wide.column.width, DOC_COLUMN_MAX);
  const reading = docChromeFrames(DOC_READING_OUTER + 280, false);
  assert.equal(reading.column.width, DOC_COLUMN_MAX);
  // A 1280px window still has the app sidebar (244), its margin (8), and the doc sidebar (240).
  const laptop = docChromeFrames(1280 - 244 - 8 - 240, true);
  assert.equal(laptop.column.width, 444);
  assert.ok(laptop.laneBox && laptop.laneBox.left >= laptop.column.right);
});

test("wide markdown tables scroll inside the column", () => {
  assert.match(DOC_TABLE_FRAME_CLASS, /overflow-x-auto/);
  assert.match(DOC_TABLE_FRAME_CLASS, /max-w-full/);
  assert.match(DOC_TABLE_CLASS, /w-max/);
  assert.doesNotMatch(DOC_TABLE_CLASS, /min-w-\[28rem\]/);
  const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.cline-md \.cline-md-table \{[^}]*max-width:\s*100%;[^}]*overflow-x:\s*auto;/);
  assert.match(css, /\.cline-md \.cline-md-table > table \{[^}]*width:\s*max-content;/);
  assert.match(css, /@container doc \(min-width: 1072px\) \{[^}]*margin-right:\s*304px;/);
  assert.match(css, /\.doc-lane \{[^}]*right:\s*-280px;/);
  const preview = readFileSync(new URL("../editor/mermaid-previews.tsx", import.meta.url), "utf8");
  assert.match(preview, /DOC_TABLE_FRAME_CLASS/);
  assert.doesNotMatch(preview, /min-w-\[28rem\]/);
});
