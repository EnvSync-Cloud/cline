import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { replaceDocumentPlainText } from "@cline/helpers";

function blocksuiteYjsHref(): string {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../node_modules/.pnpm");
  const dir = readdirSync(root).find((name) => name.startsWith("@blocksuite+store@0.19.5") && name.includes("_yjs@"));
  if (!dir) throw new Error("BlockSuite's yjs package was not found");
  return pathToFileURL(path.join(root, dir, "node_modules/yjs/dist/yjs.mjs")).href;
}

type BlockLike = {
  flavour: string;
  text?: { toString(): string };
  children: BlockLike[];
};

async function openSnapshot(state: Uint8Array): Promise<{ root: BlockLike; stop: () => void }> {
  const Y = await import(blocksuiteYjsHref());
  const { Schema, DocCollection } = await import("@blocksuite/store");
  const { AffineSchemas } = await import("@blocksuite/blocks");
  const schema = new Schema().register(AffineSchemas);
  const collection = new DocCollection({ schema, id: `cline-snapshot-${crypto.randomUUID()}` });
  collection.meta.initialize();
  const doc = collection.createDoc({ id: "doc-1" });
  assert.equal(doc.spaceDoc instanceof Y.Doc, true);
  doc.spaceDoc.load();
  Y.applyUpdate(doc.spaceDoc, state);
  doc.load();
  const root = doc.root as BlockLike | null;
  assert.ok(root);
  return {
    root,
    stop: () => {
      collection.forceStop();
      collection.dispose();
    },
  };
}

test("BlockSuite reads the note written by replaceDocumentPlainText", async () => {
  // Encode the old page with BlockSuite's yjs. The writer runs on the helpers
  // copy, and the editor reads the bytes back with BlockSuite's copy.
  const Y = await import(blocksuiteYjsHref());
  const prior = new Y.Doc();
  const blocks = prior.getMap("blocks");
  const page = new Y.Map();
  const pageChildren = new Y.Array();
  pageChildren.push(["note"]);
  page.set("sys:id", "page");
  page.set("sys:flavour", "affine:page");
  page.set("sys:version", 2);
  page.set("sys:children", pageChildren);
  const title = new Y.Text();
  title.insert(0, "Title");
  page.set("prop:title", title);
  const note = new Y.Map();
  const noteChildren = new Y.Array();
  noteChildren.push(["p1"]);
  note.set("sys:id", "note");
  note.set("sys:flavour", "affine:note");
  note.set("sys:version", 1);
  note.set("sys:children", noteChildren);
  note.set("prop:xywh", "[0,0,498,92]");
  note.set("prop:displayMode", "both");
  const paragraph = new Y.Map();
  const old = new Y.Text();
  old.insert(0, "old one");
  paragraph.set("sys:id", "p1");
  paragraph.set("sys:flavour", "affine:paragraph");
  paragraph.set("sys:version", 1);
  paragraph.set("sys:children", new Y.Array());
  paragraph.set("prop:type", "text");
  paragraph.set("prop:text", old);
  paragraph.set("prop:collapsed", false);
  blocks.set("page", page);
  blocks.set("note", note);
  blocks.set("p1", paragraph);
  const state = replaceDocumentPlainText(Y.encodeStateAsUpdate(prior), "Hello\n\nWorld");
  prior.destroy();

  const opened = await openSnapshot(state);
  try {
    assert.equal(opened.root.flavour, "affine:page");
    const body = opened.root.children.find((child) => child.flavour === "affine:note");
    assert.ok(body);
    assert.deepEqual(
      body.children.map((child) => child.text?.toString() ?? ""),
      ["Hello", "World"],
    );
  } finally {
    opened.stop();
  }
});

test("BlockSuite reads a snapshot created from text alone", async () => {
  const opened = await openSnapshot(replaceDocumentPlainText(null, "# Hello\n\nWorld"));
  try {
    const body = opened.root.children.find((child) => child.flavour === "affine:note");
    assert.ok(body);
    assert.deepEqual(
      body.children.map((child) => ({ flavour: child.flavour, text: child.text?.toString() ?? "" })),
      [
        { flavour: "affine:paragraph", text: "Hello" },
        { flavour: "affine:paragraph", text: "World" },
      ],
    );
    assert.equal(body.children[0] && "type" in body.children[0] ? (body.children[0] as { type?: string }).type : "", "h1");
  } finally {
    opened.stop();
  }
});
