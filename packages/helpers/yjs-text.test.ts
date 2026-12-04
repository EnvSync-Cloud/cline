import assert from "node:assert/strict";
import test from "node:test";
import * as Y from "yjs";
import { extractPlainText, replaceDocumentPlainText } from "./src/yjs-text.ts";

const NATIVE = "$blocksuite:internal:native$";

function textNode(value: string): Y.Text {
  const text = new Y.Text();
  if (value) text.insert(0, value);
  return text;
}

function block(id: string, flavour: string, version: number, props: Record<string, unknown>, children: string[] = []): Y.Map<unknown> {
  const map = new Y.Map<unknown>();
  map.set("sys:id", id);
  map.set("sys:flavour", flavour);
  map.set("sys:version", version);
  const kids = new Y.Array<string>();
  if (children.length > 0) kids.push(children);
  map.set("sys:children", kids);
  for (const [key, entry] of Object.entries(props)) map.set(`prop:${key}`, entry);
  return map;
}

/** A page the editor already created: title plus two body paragraphs. */
function editorSnapshot(): Uint8Array {
  const doc = new Y.Doc();
  const blocks = doc.getMap<unknown>("blocks");
  const page = block("page", "affine:page", 2, { title: textNode("Title") }, ["surface", "note"]);
  const elements = new Y.Map<unknown>();
  elements.set("type", NATIVE);
  elements.set("value", new Y.Map());
  const surface = block("surface", "affine:surface", 5, { elements });
  const note = block("note", "affine:note", 1, { xywh: "[0,0,498,92]", displayMode: "both" }, ["p1", "p2"]);
  const first = block("p1", "affine:paragraph", 1, { type: "text", text: textNode("old one"), collapsed: false });
  const second = block("p2", "affine:paragraph", 1, { type: "text", text: textNode("old two"), collapsed: false });
  blocks.set("page", page);
  blocks.set("surface", surface);
  blocks.set("note", note);
  blocks.set("p1", first);
  blocks.set("p2", second);
  doc.getText("cline-plain").insert(0, "stale fallback");
  const state = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  return state;
}

function load(state: Uint8Array): Y.Doc {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  return doc;
}

function pageOf(doc: Y.Doc): Y.Map<unknown> {
  const blocks = doc.getMap<unknown>("blocks");
  let found: Y.Map<unknown> | null = null;
  blocks.forEach((value) => {
    if (!found && value instanceof Y.Map && value.get("sys:flavour") === "affine:page") found = value;
  });
  assert.ok(found);
  return found;
}

function blockMap(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap<unknown>("blocks");
}

function noteOf(doc: Y.Doc): Y.Map<unknown> {
  const blocks = blockMap(doc);
  const page = pageOf(doc);
  const children = page.get("sys:children");
  assert.ok(children instanceof Y.Array);
  const noteId = (children as Y.Array<string>).toArray().find((id) => {
    const block = blocks.get(id);
    return block instanceof Y.Map && block.get("sys:flavour") === "affine:note";
  });
  assert.equal(typeof noteId, "string");
  const note = blocks.get(noteId as string);
  assert.ok(note instanceof Y.Map);
  return note as Y.Map<unknown>;
}

function childBlocks(doc: Y.Doc, parent: Y.Map<unknown>): Y.Map<unknown>[] {
  const blocks = blockMap(doc);
  const children = parent.get("sys:children");
  assert.ok(children instanceof Y.Array);
  return (children as Y.Array<string>).toArray().map((id) => {
    const block = blocks.get(id);
    assert.ok(block instanceof Y.Map);
    return block as Y.Map<unknown>;
  });
}

function textsOf(blocks: Y.Map<unknown>[]): string[] {
  return blocks.map((block) => {
    const text = block.get("prop:text");
    return text instanceof Y.Text ? text.toString() : "";
  });
}

test("replacing a snapshot updates note paragraphs and keeps the page title", () => {
  const next = replaceDocumentPlainText(editorSnapshot(), "Hello\n\nWorld");
  const doc = load(next);
  try {
    const title = pageOf(doc).get("prop:title");
    assert.ok(title instanceof Y.Text);
    assert.equal(title.toString(), "Title");
    const note = noteOf(doc);
    assert.equal(note.get("prop:xywh"), "[0,0,498,92]");
    const children = childBlocks(doc, note);
    assert.deepEqual(
      children.map((block) => block.get("sys:flavour")),
      ["affine:paragraph", "affine:paragraph"],
    );
    assert.deepEqual(textsOf(children), ["Hello", "World"]);
    assert.equal(extractPlainText(next), "Hello\nWorld");
    assert.equal(doc.getText("cline-plain").toString(), "");
    assert.equal(blockMap(doc).has("p1"), false);
    assert.equal(blockMap(doc).has("p2"), false);
    const surfaceId = (pageOf(doc).get("sys:children") as Y.Array<string>).toArray()[0];
    const surface = blockMap(doc).get(surfaceId ?? "");
    assert.ok(surface instanceof Y.Map);
    assert.equal(surface.get("sys:flavour"), "affine:surface");
    const elements = surface.get("prop:elements");
    assert.ok(elements instanceof Y.Map);
    assert.equal(elements.get("type"), NATIVE);
  } finally {
    doc.destroy();
  }
});

test("a second update replaces the body again", () => {
  const first = replaceDocumentPlainText(editorSnapshot(), "Hello\n\nWorld");
  const second = replaceDocumentPlainText(first, "## Current\n\n- [DEV-54](/issues/DEV-54)\n  - nested\n\n```ts\nconst ready = true;\n```");
  const doc = load(second);
  try {
    const title = pageOf(doc).get("prop:title");
    assert.ok(title instanceof Y.Text);
    assert.equal(title.toString(), "Title");
    const note = noteOf(doc);
    const top = childBlocks(doc, note);
    assert.equal(top[0]?.get("sys:flavour"), "affine:paragraph");
    assert.equal(top[0]?.get("prop:type"), "h2");
    assert.equal((top[0]?.get("prop:text") as Y.Text).toString(), "Current");
    assert.equal(top[1]?.get("sys:flavour"), "affine:list");
    const delta = (top[1]?.get("prop:text") as Y.Text).toDelta() as { insert: string; attributes?: { link?: string } }[];
    assert.equal(delta[0]?.insert, "DEV-54");
    assert.equal(delta[0]?.attributes?.link, "/issues/DEV-54");
    const nested = childBlocks(doc, top[1] as Y.Map<unknown>);
    assert.equal(nested[0]?.get("sys:flavour"), "affine:list");
    assert.equal((nested[0]?.get("prop:text") as Y.Text).toString(), "nested");
    assert.equal(top[2]?.get("sys:flavour"), "affine:code");
    assert.equal(top[2]?.get("prop:language"), "ts");
    assert.equal((top[2]?.get("prop:text") as Y.Text).toString(), "const ready = true;");
    const extracted = extractPlainText(second);
    assert.equal(extracted.includes("Hello"), false);
    assert.equal(extracted.includes("old one"), false);
    assert.equal(extracted.includes("Title"), false);
    assert.match(extracted, /Current/);
    assert.match(extracted, /DEV-54/);
    assert.match(extracted, /const ready = true;/);
  } finally {
    doc.destroy();
  }
});

test("a missing snapshot becomes a page the editor can open", () => {
  const state = replaceDocumentPlainText(null, "* **Status:** Draft");
  const doc = load(state);
  try {
    const note = noteOf(doc);
    const children = childBlocks(doc, note);
    assert.equal(children.length, 1);
    assert.equal(children[0]?.get("sys:flavour"), "affine:list");
    const delta = (children[0]?.get("prop:text") as Y.Text).toDelta() as { insert: string; attributes?: { bold?: boolean } }[];
    assert.equal(delta[0]?.insert, "Status:");
    assert.equal(delta[0]?.attributes?.bold, true);
    assert.match(extractPlainText(state), /Status:/);
    assert.match(extractPlainText(state), /Draft/);
  } finally {
    doc.destroy();
  }
});

test("an empty body leaves one empty paragraph", () => {
  const state = replaceDocumentPlainText(editorSnapshot(), "  ");
  const doc = load(state);
  try {
    const children = childBlocks(doc, noteOf(doc));
    assert.equal(children.length, 1);
    assert.equal((children[0]?.get("prop:text") as Y.Text).toString(), "");
    assert.equal(extractPlainText(state), "");
  } finally {
    doc.destroy();
  }
});

test("a multiline title dump is cleared and an empty note falls back to that title", () => {
  const doc = new Y.Doc();
  const blocks = doc.getMap<unknown>("blocks");
  blocks.set("page", block("page", "affine:page", 2, { title: textNode("new body\nsecond line") }, ["note"]));
  blocks.set("note", block("note", "affine:note", 1, {}, ["p1"]));
  blocks.set("p1", block("p1", "affine:paragraph", 1, { type: "text", text: textNode(""), collapsed: false }));
  const dumped = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  assert.equal(extractPlainText(dumped), "new body\nsecond line");

  const rewritten = replaceDocumentPlainText(dumped, "visible");
  const next = load(rewritten);
  try {
    const title = pageOf(next).get("prop:title");
    assert.ok(title instanceof Y.Text);
    assert.equal(title.toString(), "");
    assert.deepEqual(textsOf(childBlocks(next, noteOf(next))), ["visible"]);
  } finally {
    next.destroy();
  }
});
