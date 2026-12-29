import * as Y from "yjs";
import { formatPipeTable, inlineRuns, looksLikeImportedMarkdown, parseMarkdownBlocks, parsePipeTable, type InlineRun, type MarkdownBlock } from "./markdown-blocks.js";

const NATIVE_UNIQ_IDENTIFIER = "$blocksuite:internal:native$";

const NOTE_PROPS = {
  xywh: "[0,0,498,92]",
  background: "--affine-note-background-white",
  index: "a0",
  lockedBySelf: false,
  hidden: false,
  displayMode: "both",
  edgeless: {
    style: {
      borderRadius: 8,
      borderSize: 4,
      borderStyle: "none",
      shadowType: "--affine-note-shadow-box",
    },
  },
};

function asMap(value: unknown): Y.Map<unknown> | null {
  return value instanceof Y.Map ? value : null;
}

function childIds(block: Y.Map<unknown>): string[] {
  const children = block.get("sys:children");
  if (!(children instanceof Y.Array)) return [];
  return children.toArray().filter((id): id is string => typeof id === "string");
}

function childrenOf(block: Y.Map<unknown>): Y.Array<string> {
  const children = block.get("sys:children");
  if (children instanceof Y.Array) return children as Y.Array<string>;
  const created = new Y.Array<string>();
  block.set("sys:children", created);
  return created;
}

function parentedIds(blocks: Y.Map<unknown>): Set<string> {
  const ids = new Set<string>();
  blocks.forEach((value) => {
    if (value instanceof Y.Map) {
      for (const id of childIds(value)) ids.add(id);
    }
  });
  return ids;
}

function yObject(value: Record<string, unknown>): Y.Map<unknown> {
  const map = new Y.Map<unknown>();
  for (const [key, child] of Object.entries(value)) {
    if (child !== null && typeof child === "object" && !Array.isArray(child) && !(child instanceof Y.AbstractType)) {
      map.set(key, yObject(child as Record<string, unknown>));
    } else {
      map.set(key, child);
    }
  }
  return map;
}

function richText(runs: { text: string; bold?: boolean; italic?: boolean; code?: boolean; link?: string }[]): Y.Text {
  const text = new Y.Text();
  let index = 0;
  for (const run of runs) {
    if (!run.text) continue;
    const attributes: Record<string, boolean | string> = {};
    if (run.bold) attributes.bold = true;
    if (run.italic) attributes.italic = true;
    if (run.code) attributes.code = true;
    if (run.link) attributes.link = run.link;
    // An omitted attribute object continues the previous marks. An empty object clears them.
    text.insert(index, run.text, attributes);
    index += run.text.length;
  }
  return text;
}

function createBlock(blocks: Y.Map<unknown>, parent: Y.Map<unknown> | null, flavour: string, version: number, props: Record<string, unknown>, index?: number): Y.Map<unknown> {
  const id = crypto.randomUUID();
  const block = new Y.Map<unknown>();
  blocks.set(id, block);
  block.set("sys:id", id);
  block.set("sys:flavour", flavour);
  block.set("sys:version", version);
  block.set("sys:children", new Y.Array<string>());
  for (const [key, value] of Object.entries(props)) {
    if (value !== undefined) block.set(`prop:${key}`, value);
  }
  if (parent) {
    const children = childrenOf(parent);
    if (index == null || index >= children.length) children.push([id]);
    else children.insert(index, [id]);
  }
  return block;
}

function rootPage(blocks: Y.Map<unknown>): Y.Map<unknown> | null {
  const parented = parentedIds(blocks);
  let first: Y.Map<unknown> | null = null;
  let root: Y.Map<unknown> | null = null;
  blocks.forEach((value) => {
    if (!(value instanceof Y.Map) || value.get("sys:flavour") !== "affine:page") return;
    if (!first) first = value;
    const id = value.get("sys:id");
    if (!root && typeof id === "string" && !parented.has(id)) root = value;
  });
  return root ?? first;
}

function ensurePage(blocks: Y.Map<unknown>): Y.Map<unknown> {
  return (
    rootPage(blocks) ??
    createBlock(blocks, null, "affine:page", 2, {
      title: new Y.Text(),
    })
  );
}

function pageHasSurface(page: Y.Map<unknown>, blocks: Y.Map<unknown>): boolean {
  return childIds(page).some((id) => blocks.get(id) instanceof Y.Map && (blocks.get(id) as Y.Map<unknown>).get("sys:flavour") === "affine:surface");
}

function ensureSurface(blocks: Y.Map<unknown>, page: Y.Map<unknown>): void {
  if (pageHasSurface(page, blocks)) return;
  const elements = new Y.Map<unknown>();
  elements.set("type", NATIVE_UNIQ_IDENTIFIER);
  elements.set("value", new Y.Map());
  createBlock(blocks, page, "affine:surface", 5, { elements }, 0);
}

function notesUnder(page: Y.Map<unknown>, blocks: Y.Map<unknown>): Y.Map<unknown>[] {
  const notes: Y.Map<unknown>[] = [];
  const seen = new Set<Y.Map<unknown>>();
  for (const id of childIds(page)) {
    const block = asMap(blocks.get(id));
    if (block?.get("sys:flavour") === "affine:note") {
      notes.push(block);
      seen.add(block);
    }
  }
  blocks.forEach((value) => {
    if (value instanceof Y.Map && value.get("sys:flavour") === "affine:note" && !seen.has(value)) notes.push(value);
  });
  return notes;
}

function noteProps(): Record<string, unknown> {
  return {
    xywh: NOTE_PROPS.xywh,
    background: NOTE_PROPS.background,
    index: NOTE_PROPS.index,
    lockedBySelf: NOTE_PROPS.lockedBySelf,
    hidden: NOTE_PROPS.hidden,
    displayMode: NOTE_PROPS.displayMode,
    edgeless: yObject(NOTE_PROPS.edgeless),
  };
}

function deleteBlockTree(blocks: Y.Map<unknown>, id: string): void {
  const block = asMap(blocks.get(id));
  if (block) {
    for (const childId of childIds(block)) deleteBlockTree(blocks, childId);
  }
  if (blocks.has(id)) blocks.delete(id);
}

function clearChildren(blocks: Y.Map<unknown>, block: Y.Map<unknown>): void {
  const children = block.get("sys:children");
  const ids = childIds(block);
  if (children instanceof Y.Array && children.length > 0) children.delete(0, children.length);
  for (const id of ids) deleteBlockTree(blocks, id);
}

function clearMultilineTitle(page: Y.Map<unknown>): void {
  const title = page.get("prop:title");
  if (title instanceof Y.Text && title.toString().includes("\n") && title.length > 0) title.delete(0, title.length);
}

function forgetFallbackText(doc: Y.Doc): void {
  // Deleting a root type makes encodeStateAsUpdate throw. Clear the legacy node instead.
  if (!doc.share.has("cline-plain")) return;
  const stale = doc.getText("cline-plain");
  if (stale.length > 0) stale.delete(0, stale.length);
}

function shouldParseMarkdown(text: string): boolean {
  if (looksLikeImportedMarkdown(text)) return true;
  return /^(#{1,6} |[*+-] |\d+\. |> |```|\| )/m.test(text);
}

function bodyBlocks(text: string): MarkdownBlock[] {
  const markdown = text.replace(/\u0000/g, "").replace(/\r\n/g, "\n").trim();
  if (!markdown) return [];
  if (shouldParseMarkdown(markdown)) return parseMarkdownBlocks(markdown);
  return markdown
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => ({ kind: "paragraph" as const, type: "text" as const, inlines: inlineRuns(line) }));
}

function addContent(blocks: Y.Map<unknown>, parent: Y.Map<unknown>, block: MarkdownBlock): Y.Map<unknown> | null {
  if (block.kind === "divider") return createBlock(blocks, parent, "affine:divider", 1, {});
  if (block.kind === "code") {
    return createBlock(blocks, parent, "affine:code", 1, {
      text: new Y.Text(block.text),
      language: block.language,
      wrap: false,
      caption: "",
    });
  }
  if (block.kind === "paragraph") {
    return createBlock(blocks, parent, "affine:paragraph", 1, {
      type: block.type,
      text: richText(block.inlines),
      collapsed: false,
    });
  }
  if (block.kind === "table") {
    return createBlock(blocks, parent, "affine:code", 1, {
      text: new Y.Text(formatPipeTable(block.rows)),
      language: "md-table",
      wrap: false,
      caption: "",
    });
  }
  return createBlock(blocks, parent, "affine:list", 1, {
    type: block.type,
    text: richText(block.inlines),
    checked: block.checked,
    collapsed: false,
    order: block.order,
  });
}

function writeNoteBody(blocks: Y.Map<unknown>, note: Y.Map<unknown>, text: string): void {
  const blocksToWrite = bodyBlocks(text);
  if (blocksToWrite.length === 0) {
    createBlock(blocks, note, "affine:paragraph", 1, { type: "text", text: new Y.Text(), collapsed: false });
    return;
  }
  const stack: { depth: number; block: Y.Map<unknown> }[] = [];
  for (const block of blocksToWrite) {
    if (block.kind !== "list") {
      stack.length = 0;
      addContent(blocks, note, block);
      continue;
    }
    while (stack.length > 0 && (stack[stack.length - 1]?.depth ?? 0) >= block.depth) stack.pop();
    const parent = stack.length > 0 ? stack[stack.length - 1]?.block ?? note : note;
    const created = addContent(blocks, parent, block);
    if (created) stack.push({ depth: block.depth, block: created });
  }
}

function collectValue(value: unknown, parts: string[]): void {
  if (value instanceof Y.Text || value instanceof Y.XmlText) {
    const text = value.toString().replace(/\u0000/g, "").trim();
    if (text) parts.push(text);
    return;
  }
  if (value instanceof Y.Map || value instanceof Y.Array) value.forEach((child) => collectValue(child, parts));
}

function collectBlockText(blocks: Y.Map<unknown>, id: string, parts: string[]): void {
  const block = asMap(blocks.get(id));
  if (!block) return;
  const flavour = block.get("sys:flavour");
  block.forEach((value, key) => {
    if (key === "sys:children") return;
    if (flavour === "affine:page" && key === "prop:title") return;
    collectValue(value, parts);
  });
  for (const childId of childIds(block)) collectBlockText(blocks, childId, parts);
}

function titleText(page: Y.Map<unknown>): string {
  const title = page.get("prop:title");
  if (!(title instanceof Y.Text)) return "";
  return title.toString().replace(/\u0000/g, "").trim();
}

/**
 * Text the editor can show. A note body wins over the hidden page title.
 * A multiline title is the old writer dumping the body into that title, so it
 * is kept only when the note is still empty. `cline-plain` is the same kind of fallback.
 */
export function extractPlainText(state: Uint8Array): string {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, state);
    // share.get returns a plain AbstractType until getMap/getText upgrades it.
    if (doc.share.has("blocks")) {
      const blocks = doc.getMap<unknown>("blocks");
      const page = rootPage(blocks);
      if (page) {
        const parts: string[] = [];
        for (const id of childIds(page)) collectBlockText(blocks, id, parts);
        if (parts.length > 0) return parts.join("\n");
        const dumped = titleText(page);
        if (dumped.includes("\n")) return dumped;
      }
    }
    if (doc.share.has("cline-plain")) {
      const text = doc.getText("cline-plain").toString().replace(/\u0000/g, "").trim();
      if (text) return text;
    }
    return "";
  } finally {
    doc.destroy();
  }
}

/**
 * Replace the visible BlockSuite note with `text`.
 * The stored snapshot is the space doc (`blocks` map). Writing the first
 * Y.Text only updates the hidden page title and leaves the old paragraphs
 * on screen.
 */
type TextDelta = { insert?: unknown; attributes?: { bold?: boolean; italic?: boolean; code?: boolean; link?: string } };

function runsFromYText(value: unknown): InlineRun[] {
  if (!(value instanceof Y.Text)) return [];
  const delta = value.toDelta() as TextDelta[];
  const runs: InlineRun[] = [];
  for (const part of delta) {
    if (typeof part.insert !== "string" || part.insert.length === 0) continue;
    const run: InlineRun = { text: part.insert };
    if (part.attributes?.bold) run.bold = true;
    if (part.attributes?.italic) run.italic = true;
    if (part.attributes?.code) run.code = true;
    if (typeof part.attributes?.link === "string" && part.attributes.link) run.link = part.attributes.link;
    runs.push(run);
  }
  return runs;
}

function markdownFromBlock(blocks: Y.Map<unknown>, block: Y.Map<unknown>, depth: number): MarkdownBlock[] {
  const flavour = block.get("sys:flavour");
  if (flavour === "affine:divider") return [{ kind: "divider" }];
  if (flavour === "affine:code") {
    const text = block.get("prop:text");
    const source = text instanceof Y.Text ? text.toString() : "";
    const language = typeof block.get("prop:language") === "string" ? (block.get("prop:language") as string) : null;
    if ((language ?? "").toLowerCase() === "md-table") {
      const table = parsePipeTable(source);
      return table ? [{ kind: "table", rows: table }] : [{ kind: "code", language, text: source }];
    }
    return [{ kind: "code", language, text: source }];
  }
  if (flavour === "affine:paragraph") {
    const type = block.get("prop:type");
    const paragraphType = type === "h1" || type === "h2" || type === "h3" || type === "h4" || type === "h5" || type === "h6" || type === "quote" ? type : "text";
    return [{ kind: "paragraph", type: paragraphType, inlines: runsFromYText(block.get("prop:text")) }];
  }
  if (flavour === "affine:list") {
    const type = block.get("prop:type");
    const listType = type === "numbered" || type === "todo" ? type : "bulleted";
    const order = typeof block.get("prop:order") === "number" ? (block.get("prop:order") as number) : null;
    const item: MarkdownBlock = {
      kind: "list",
      type: listType,
      depth,
      checked: block.get("prop:checked") === true,
      order,
      inlines: runsFromYText(block.get("prop:text")),
    };
    const children = childIds(block).flatMap((id) => {
      const child = asMap(blocks.get(id));
      return child ? markdownFromBlock(blocks, child, depth + 1) : [];
    });
    return [item, ...children];
  }
  return childIds(block).flatMap((id) => {
    const child = asMap(blocks.get(id));
    return child ? markdownFromBlock(blocks, child, depth) : [];
  });
}

/** Blocks the editor would show. A note that is still one or more raw Markdown paragraphs is parsed. */
export function snapshotMarkdownBlocks(state: Uint8Array): MarkdownBlock[] | null {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, state);
    if (!doc.share.has("blocks")) return null;
    const blocks = doc.getMap<unknown>("blocks");
    const page = rootPage(blocks);
    if (!page) return null;
    const note = notesUnder(page, blocks)[0];
    if (!note) return null;
    const content = childIds(note).flatMap((id) => {
      const child = asMap(blocks.get(id));
      return child ? markdownFromBlock(blocks, child, 0) : [];
    });
    if (content.length === 0) return null;
    if (content.every((block) => block.kind === "paragraph" && block.type === "text" && block.inlines.every((run) => !run.bold && !run.italic && !run.code && !run.link))) {
      const raw = content.map((block) => (block.kind === "paragraph" ? block.inlines.map((run) => run.text).join("") : "")).join("\n");
      if (looksLikeImportedMarkdown(raw) || /\[([^\]]+)\]\(([^)\s]+)\)|`[^`]+`|\|/.test(raw)) {
        const parsed = parseMarkdownBlocks(raw);
        if (parsed.length > 0) return parsed;
      }
    }
    return content;
  } catch {
    return null;
  } finally {
    doc.destroy();
  }
}

export function replaceDocumentPlainText(state: Uint8Array | null, text: string): Uint8Array {
  const doc = new Y.Doc();
  try {
    if (state && state.byteLength > 0) Y.applyUpdate(doc, state);
    doc.transact(() => {
      forgetFallbackText(doc);
      const blocks = doc.getMap<unknown>("blocks");
      const page = ensurePage(blocks);
      clearMultilineTitle(page);
      ensureSurface(blocks, page);
      const notes = notesUnder(page, blocks);
      if (notes.length === 0) notes.push(createBlock(blocks, page, "affine:note", 1, noteProps()));
      for (const note of notes) clearChildren(blocks, note);
      const note = notes[0];
      if (note) writeNoteBody(blocks, note, text);
    });
    return Y.encodeStateAsUpdate(doc);
  } finally {
    doc.destroy();
  }
}
