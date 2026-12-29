"use client";

import { captureDocEdited } from "@/lib/analytics/client";
import { publishBlockSelection } from "@/components/docs/doc-events";
import { usePreferences } from "@/components/providers/preferences-provider";
import { ConfigExtension } from "@blocksuite/block-std";
import { AffineSchemas, LinkedWidgetUtils, PageEditorBlockSpecs } from "@blocksuite/blocks";
import { effects as registerBlocks } from "@blocksuite/blocks/effects";
import { effects as registerPresets } from "@blocksuite/presets/effects";
import { AffineEditorContainer } from "@blocksuite/presets";
import { DocCollection, Schema, Text, type BlockModel, type Doc } from "@blocksuite/store";
import { looksLikeImportedMarkdown, parseMarkdownBlocks, type InlineRun, type MarkdownBlock } from "./markdown-blocks";
import { BlockActions, type BlockCommand } from "./block-actions";
import { RichBlockPreviews, readDiagrams, readTables, type DiagramBlock, type TableBlock } from "./mermaid-previews";
import { saveDocSnapshotAction } from "@/lib/actions/docs";
import type { BlobSource } from "@blocksuite/sync";
import { TWEMOJI_ASSET_BASE } from "@cline/config";
import { docChannelName } from "@cline/helpers/channels";
import type { EmojiCustom } from "@cline/ui";
import { HocuspocusProvider } from "@hocuspocus/provider";
import twemoji from "@twemoji/api";
import { html } from "lit";
import { useEffect, useRef, useState } from "react";

const SHORTCODE = /:([a-z0-9_]+):/g;

function replaceShortcodes(root: HTMLElement, custom: EmojiCustom[], animated: boolean) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: globalThis.Text[] = [];
  let current = walker.nextNode();
  while (current) {
    if (current.textContent?.includes(":")) nodes.push(current as unknown as globalThis.Text);
    current = walker.nextNode();
  }
  for (const node of nodes) {
    const text = node.textContent ?? "";
    const pattern = new RegExp(SHORTCODE.source, "g");
    if (!pattern.test(text)) continue;
    pattern.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const match of text.matchAll(pattern)) {
      const index = match.index ?? 0;
      if (index > last) frag.append(text.slice(last, index));
      const found = custom.find((item) => item.shortcode === match[1]);
      if (!found) frag.append(match[0]);
      else frag.append(emojiImage(found, match[0], animated));
      last = index + match[0].length;
    }
    if (last < text.length) frag.append(text.slice(last));
    node.replaceWith(frag);
  }
}

function emojiImage(found: EmojiCustom, token: string, animated: boolean) {
  const img = document.createElement("img");
  img.alt = token;
  img.className = "emoji";
  img.draggable = false;
  img.dataset.emoji = "";
  if (!animated && found.animated) {
    const probe = new Image();
    probe.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = probe.naturalWidth || 64;
      canvas.height = probe.naturalHeight || 64;
      canvas.getContext("2d")?.drawImage(probe, 0, 0);
      try {
        img.src = canvas.toDataURL("image/png");
      } catch {
        img.src = found.src;
      }
    };
    probe.onerror = () => {
      img.src = found.src;
    };
    probe.src = found.src;
  } else {
    img.src = found.src;
  }
  return img;
}

function ensureEffects() {
  if (customElements.get("editor-host") && customElements.get("affine-paragraph") && customElements.get("affine-editor-container")) return;
  const define = customElements.define.bind(customElements);
  customElements.define = ((name: string, constructor: CustomElementConstructor, options?: ElementDefinitionOptions) => {
    if (customElements.get(name)) return;
    define(name, constructor, options);
  }) as typeof customElements.define;
  try {
    registerBlocks();
    registerPresets();
  } finally {
    customElements.define = define;
  }
}

type BlockNode = {
  id: string;
  flavour: string;
  text?: { toString(): string };
  children?: BlockNode[];
};

type InlineEditor = {
  getInlineRange(): { index: number; length: number } | null;
  deleteText(range: { index: number; length: number }): void;
  setInlineRange(range: { index: number; length: number }): void;
  insertText(range: { index: number; length: number }, text: string): void;
};

function walk(node: BlockNode | null | undefined, visit: (node: BlockNode) => void) {
  if (!node) return;
  visit(node);
  node.children?.forEach((child) => walk(child, visit));
}

function plainText(doc: Doc): string {
  let value = "";
  walk(doc.root as unknown as BlockNode, (node) => {
    if (node.text) value += `${node.text.toString()}\n`;
  });
  return value.trim();
}

function excerptsOf(doc: Doc): Record<string, string> {
  const excerpts: Record<string, string> = {};
  walk(doc.root as unknown as BlockNode, (node) => {
    const text = node.text?.toString().trim();
    if (text) excerpts[node.id] = text.slice(0, 240);
  });
  return excerpts;
}

function addMarkdownBlock(doc: Doc, parentId: string, block: MarkdownBlock) {
  if (block.kind === "divider") {
    doc.addBlock("affine:divider", {}, parentId);
    return;
  }
  if (block.kind === "code") {
    doc.addBlock("affine:code", { text: new Text(block.text), language: block.language, wrap: false, caption: "" }, parentId);
    return;
  }
  if (block.kind === "paragraph") {
    doc.addBlock("affine:paragraph", { type: block.type, text: richTextFromRuns(block.inlines), collapsed: false }, parentId);
    return;
  }
  if (block.kind === "table") {
    const source = block.rows.map((row) => `| ${row.join(" | ")} |`).join("\n");
    doc.addBlock("affine:code", { text: new Text(source), language: "md-table", wrap: false, caption: "" }, parentId);
  }
}

function richTextFromRuns(runs: InlineRun[]): Text {
  if (runs.length === 0) return new Text("");
  return new Text(
    runs.map((run) => {
      const attributes: Record<string, unknown> = {};
      if (run.bold) attributes.bold = true;
      if (run.italic) attributes.italic = true;
      if (run.code) attributes.code = true;
      if (run.link) attributes.link = run.link;
      return Object.keys(attributes).length > 0 ? { insert: run.text, attributes } : { insert: run.text };
    }),
  );
}

function placeMarkdown(doc: Doc, noteId: string, blocks: MarkdownBlock[]) {
  const stack: { depth: number; id: string }[] = [];
  for (const block of blocks) {
    if (block.kind !== "list") {
      stack.length = 0;
      addMarkdownBlock(doc, noteId, block);
      continue;
    }
    while (stack.length > 0 && (stack[stack.length - 1]?.depth ?? 0) >= block.depth) stack.pop();
    const parentId = stack.length > 0 ? stack[stack.length - 1]?.id ?? noteId : noteId;
    const id = doc.addBlock(
      "affine:list",
      { type: block.type, text: richTextFromRuns(block.inlines), checked: block.checked, collapsed: false, order: block.order },
      parentId,
    );
    stack.push({ depth: block.depth, id });
  }
}

function noteModel(doc: Doc): BlockModel | null {
  return doc.getBlockByFlavour("affine:note")[0] ?? null;
}

type NoteChild = { flavour: string; type?: string; text?: { toString(): string }; id: string };

/** True when every body block is still a plain paragraph, so Markdown syntax was stored as text. */
function rawMarkdownSource(content: NoteChild[]): string | null {
  if (content.length === 0) return null;
  const plain = content.every((child) => child.flavour === "affine:paragraph" && (child.type == null || child.type === "text"));
  if (!plain) return null;
  const raw = content.map((child) => child.text?.toString() ?? "").join("\n");
  if (!looksLikeImportedMarkdown(raw) && !/\[[^\]]+\]\([^)]+\)|`[^`]+`|\|.+\|/.test(raw)) return null;
  const blocks = parseMarkdownBlocks(raw);
  const rich = blocks.some(
    (block) => block.kind !== "paragraph" || block.type !== "text" || block.inlines.some((run) => run.bold || run.italic || run.code || run.link),
  );
  return rich ? raw : null;
}

/** Turn imported markdown paragraphs into headings, lists, tables, and inline marks. Runs once. */
function expandImportedMarkdown(doc: Doc): boolean {
  if (doc.readonly) return false;
  const note = noteModel(doc);
  if (!note) return false;
  const content = note.children.filter((child) => child.flavour !== "affine:surface") as NoteChild[];
  const raw = rawMarkdownSource(content);
  if (!raw) return false;
  const blocks = parseMarkdownBlocks(raw);
  if (blocks.length === 0) return false;
  doc.transact(() => {
    placeMarkdown(doc, note.id, blocks);
    for (const child of content) {
      const model = note.children.find((item) => item.id === child.id);
      if (model) doc.deleteBlock(model);
    }
  });
  return true;
}

function seedPage(doc: Doc, text: string, done: (converted: boolean) => void) {
  doc.load(() => {
    let converted = false;
    try {
      if (!doc.root) {
        const pageId = doc.addBlock("affine:page", {});
        doc.addBlock("affine:surface", {}, pageId);
        const noteId = doc.addBlock("affine:note", {}, pageId);
        const markdown = text.trim();
        const seeded = markdown ? parseMarkdownBlocks(markdown) : [];
        const rich = seeded.some(
          (block) => block.kind !== "paragraph" || block.type !== "text" || block.inlines.some((run) => run.bold || run.italic || run.code || run.link),
        );
        if (markdown && rich) {
          placeMarkdown(doc, noteId, seeded);
          converted = true;
        } else doc.addBlock("affine:paragraph", { type: "text", text: new Text(markdown) }, noteId);
      } else {
        converted = expandImportedMarkdown(doc);
      }
    } catch {
      if (!doc.root) {
        const pageId = doc.addBlock("affine:page", {});
        doc.addBlock("affine:surface", {}, pageId);
        const noteId = doc.addBlock("affine:note", {}, pageId);
        doc.addBlock("affine:paragraph", { type: "text", text: new Text(text) }, noteId);
      }
    }
    done(converted);
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const size = 0x8000;
  for (let index = 0; index < bytes.length; index += size) {
    binary += String.fromCharCode(...bytes.subarray(index, index + size));
  }
  return btoa(binary);
}

function persistConverted(docId: string, doc: Doc) {
  const encode = (DocCollection.Y as { encodeStateAsUpdate?: (doc: unknown) => Uint8Array }).encodeStateAsUpdate;
  if (!encode) return;
  const bytes = encode(doc.spaceDoc);
  void saveDocSnapshotAction(docId, bytesToBase64(bytes)).catch(() => undefined);
}

export type EditorMention = { id: string; label: string; kind: "person" | "doc" | "issue" };

function mentionExtension(mentions: EditorMention[], collection: DocCollection) {
  const icon = html`<span style="display:inline-block;width:14px;text-align:center">@</span>`;
  return ConfigExtension("affine:page", {
    linkedWidget: {
      getMenus(query: string, abort: () => void, _host: unknown, inlineEditor: InlineEditor) {
        const needle = query.trim().toLowerCase();
        const groups = (["person", "doc", "issue"] as const).map((kind) => {
          const name = kind === "person" ? "People" : kind === "doc" ? "Docs" : "Issues";
          const items = mentions
            .filter((item) => item.kind === kind && item.label.toLowerCase().includes(needle))
            .slice(0, 8)
            .map((item) => ({
              key: `${item.kind}-${item.id}`,
              name: item.label,
              icon,
              action: () => {
                // abort() closes the menu and deletes the trigger plus query.
                abort();
                if (item.kind === "doc") {
                  const meta = collection.meta.getDocMeta(item.id);
                  if (!meta) collection.meta.addDocMeta({ id: item.id, title: item.label, tags: [], createDate: Date.now() });
                  else collection.meta.setDocMeta(item.id, { title: item.label });
                  LinkedWidgetUtils.insertLinkedNode({ inlineEditor: inlineEditor as never, docId: item.id });
                  return;
                }
                const next = inlineEditor.getInlineRange();
                if (!next) return;
                inlineEditor.insertText(next, item.kind === "person" ? `@${item.label} ` : `${item.label} `);
              },
            }));
          return { name, items };
        });
        return groups.filter((group) => group.items.length > 0);
      },
    },
  } as Record<string, unknown>);
}

function findBlock(model: BlockModel | null, id: string): BlockModel | null {
  if (!model) return null;
  if (model.id === id) return model;
  for (const child of model.children ?? []) {
    const found = findBlock(child, id);
    if (found) return found;
  }
  return null;
}

function applyBlockCommand(doc: Doc, blockId: string, command: BlockCommand) {
  if (command.kind === "copy-link") return;
  const model = findBlock(doc.root, blockId);
  if (!model || model.flavour === "affine:page" || model.flavour === "affine:note" || model.flavour === "affine:surface") return;
  const parent = model.parent;
  const text = model.text?.toString() ?? "";
  const index = parent ? parent.children.indexOf(model) : 0;
  if (command.kind === "delete") {
    doc.deleteBlock(model);
    return;
  }
  if (command.kind === "duplicate" && parent) {
    const flavour = model.flavour === "affine:list" || model.flavour === "affine:code" || model.flavour === "affine:paragraph" ? model.flavour : "affine:paragraph";
    const blockType = flavour === "affine:paragraph" ? "text" : flavour === "affine:list" ? "bulleted" : undefined;
    doc.addBlock(flavour, { type: blockType, text: new Text(text), collapsed: false }, parent.id, index + 1);
    return;
  }
  if (command.kind === "turn") {
    const into = command.into;
    const list = into === "bulleted" || into === "numbered";
    if (list) {
      if (model.flavour === "affine:list") doc.updateBlock(model, { type: into });
      else if (parent) {
        doc.addBlock("affine:list", { type: into, text: new Text(text), checked: false, collapsed: false, order: null }, parent.id, Math.max(index, 0));
        doc.deleteBlock(model);
      }
      return;
    }
    if (model.flavour === "affine:paragraph") doc.updateBlock(model, { type: into });
    else if (parent) {
      doc.addBlock("affine:paragraph", { type: into, text: new Text(text), collapsed: false }, parent.id, Math.max(index, 0));
      doc.deleteBlock(model);
    }
    return;
  }
  if (command.kind === "move" && parent) {
    const next = command.direction === "up" ? index - 1 : index + 1;
    if (next < 0 || next >= parent.children.length) return;
    const mover = doc as Doc & { moveBlocks?: (models: BlockModel[], parentModel: BlockModel, target: number) => void };
    if (mover.moveBlocks) mover.moveBlocks([model], parent, command.direction === "up" ? next : next + 1);
  }
}

function watchSelection(editor: AffineEditorContainer, docId: string, doc: Doc, onBlock?: (blockId: string) => void): () => void {
  let frames = 0;
  let raf = 0;
  let cancelled = false;
  let subscription: { dispose(): void } | null = null;
  type SelectionLike = { type: string; blockId?: string; from?: { blockId?: string } };
  const attach = () => {
    raf = 0;
    if (cancelled) return;
    const host = editor.host as {
      selection?: { slots: { changed: { on(cb: (selections: SelectionLike[]) => void): { dispose(): void } | void } } };
    } | null;
    if (!host?.selection) {
      if (frames++ < 40) raf = requestAnimationFrame(attach);
      return;
    }
    const publish = (blockId: string, open = false) => {
      const excerpts = excerptsOf(doc);
      publishBlockSelection({ docId, blockId, excerpt: excerpts[blockId] ?? "", excerpts, open });
    };
    const handle = host.selection.slots.changed.on((selections) => {
      if (cancelled) return;
      const text = selections.find((selection) => selection.type === "text");
      const block = selections.find((selection) => selection.type === "block");
      const blockId = text?.from?.blockId || text?.blockId || block?.blockId;
      if (!blockId) return;
      onBlock?.(blockId);
      publish(blockId);
    });
    if (handle && typeof handle.dispose === "function") subscription = handle;
    publishBlockSelection({ docId, blockId: "", excerpt: "", excerpts: excerptsOf(doc) });
  };
  attach();
  return () => {
    cancelled = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    try {
      subscription?.dispose();
    } catch {
      // The editor host may already be torn down.
    }
    subscription = null;
  };
}

export function BlockSuiteEditor({
  docId,
  ownerType,
  ownerId,
  readOnly = false,
  initialText = "",
  onLive,
  mentions = [],
}: {
  docId: string;
  ownerType: "doc" | "issue";
  ownerId: string;
  readOnly?: boolean;
  initialText?: string;
  onLive?: () => void;
  mentions?: EditorMention[];
}) {
  // React owns the outer wrapper. Lit owns everything inside `hostRef`; React never
  // renders children into it and nothing else writes to its DOM.
  const hostRef = useRef<HTMLDivElement>(null);
  const { emojis, preferences } = usePreferences();
  const emojisRef = useRef(emojis);
  const animatedRef = useRef(!preferences.disableAnimated);
  emojisRef.current = emojis;
  animatedRef.current = !preferences.disableAnimated;
  const onLiveRef = useRef(onLive);
  const initialTextRef = useRef(initialText);
  const ownerTypeRef = useRef(ownerType);
  const ownerIdRef = useRef(ownerId);
  const mentionsRef = useRef(mentions);
  onLiveRef.current = onLive;
  initialTextRef.current = initialText;
  ownerTypeRef.current = ownerType;
  ownerIdRef.current = ownerId;
  mentionsRef.current = mentions;
  const [banner, setBanner] = useState<string | null>(null);
  const [diagrams, setDiagrams] = useState<DiagramBlock[]>([]);
  const [tables, setTables] = useState<TableBlock[]>([]);
  const [diagramRoot, setDiagramRoot] = useState<HTMLElement | null>(null);
  const [selectedBlock, setSelectedBlock] = useState<string | null>(null);
  const docRef = useRef<Doc | null>(null);

  useEffect(() => {
    const root = hostRef.current;
    if (!root) return;
    let disposed = false;
    let provider: HocuspocusProvider | null = null;
    let collection: DocCollection | null = null;
    let mounted = false;
    let synced = false;
    let timer = 0;
    let editor: AffineEditorContainer | null = null;
    let stopWatching: (() => void) | null = null;
    let stopEdit: (() => void) | null = null;
    let stopDiagrams: (() => void) | null = null;

    // BlockSuite addresses blobs by the SHA-256 of their bytes and later asks for them by that same id,
    // so the server stores each blob under a key derived from the id (`blobs/<id>`) and serves it back
    // same-origin through `/api/uploads/blob?blobId=<id>`. Uploads go through the presign + PUT proxy.
    const uploads = new Map<string, Promise<string>>();
    const cache = new Map<string, Blob>();

    async function upload(key: string, value: Blob): Promise<string> {
      const response = await fetch("/api/uploads/presign", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contentType: value.type || "application/octet-stream",
          ownerType: ownerTypeRef.current,
          ownerId: ownerIdRef.current,
          byteSize: value.size,
          blobId: key,
        }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || "Could not prepare the upload");
      }
      const payload = (await response.json()) as { uploadUrl: string; exists?: boolean };
      if (!payload.exists) {
        const uploaded = await fetch(payload.uploadUrl, {
          method: "PUT",
          body: value,
          headers: { "content-type": value.type || "application/octet-stream" },
        });
        if (!uploaded.ok) {
          const body = (await uploaded.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error || "Upload failed");
        }
      }
      cache.set(key, value);
      return key;
    }

    const blobSource: BlobSource = {
      name: "cline-uploads",
      readonly: readOnly,
      async get(key) {
        const cached = cache.get(key);
        if (cached) return cached;
        const response = await fetch(`/api/uploads/blob?blobId=${encodeURIComponent(key)}`);
        if (!response.ok) return null;
        const blob = await response.blob();
        cache.set(key, blob);
        return blob;
      },
      async set(key, value) {
        // BlockSuite can ask for the same blob twice while a paste is settling; upload it once.
        const pending = uploads.get(key) ?? upload(key, value).finally(() => uploads.delete(key));
        uploads.set(key, pending);
        return pending;
      },
      async delete() {},
      async list() {
        return [];
      },
    };

    const finishMount = (doc: Doc) => {
      if (disposed || mounted || !doc.root) return;
      try {
        ensureEffects();
        const element = document.createElement("affine-editor-container") as AffineEditorContainer;
        if (!customElements.get("editor-host")) throw new Error("The document editor did not register.");
        element.pageSpecs = [...PageEditorBlockSpecs, mentionExtension(mentionsRef.current, doc.collection)];
        element.mode = "page";
        element.doc = doc;
        // The first rich-text is BlockSuite's own page title, which this app hides.
        // Autofocus would put the caret there, so the first typed character never reaches the paragraph.
        element.autofocus = false;
        root.append(element);
        const disarmHiddenTitle = () => {
          const hidden = element.querySelector("doc-title");
          if (!(hidden instanceof HTMLElement)) return false;
          hidden.inert = true;
          return true;
        };
        if (!disarmHiddenTitle()) requestAnimationFrame(() => disarmHiddenTitle());
        editor = element;
        docRef.current = doc;
        mounted = true;
        setBanner(null);
        stopWatching = watchSelection(element, docId, doc, (id) => {
          if (!disposed) setSelectedBlock(id);
        });
        const publishDiagrams = () => {
          if (disposed) return;
          setDiagrams(readDiagrams(doc));
          setTables(readTables(doc));
        };
        publishDiagrams();
        doc.spaceDoc.on("update", publishDiagrams);
        stopDiagrams = () => doc.spaceDoc.off("update", publishDiagrams);
        setDiagramRoot(root);
        const text = plainText(doc);
        if (text || synced) onLiveRef.current?.();
      } catch (error) {
        setBanner(error instanceof Error ? error.message : "Editor failed to start");
      }
    };

    // Order matters: stop our listeners, remove the Lit element so it disconnects while its
    // collection is still alive, then tear down sync and the collection.
    const teardown = () => {
      disposed = true;
      window.clearTimeout(timer);
      stopEdit?.();
      stopEdit = null;
      stopWatching?.();
      stopWatching = null;
      stopDiagrams?.();
      stopDiagrams = null;
      setDiagrams([]);
      setTables([]);
      setDiagramRoot(null);
      const element = editor;
      editor = null;
      docRef.current = null;
      setSelectedBlock(null);
      try {
        element?.remove();
      } catch (error) {
        console.error("[editor] remove failed", error);
      }
      try {
        provider?.destroy();
      } catch (error) {
        console.error("[editor] provider destroy failed", error);
      }
      provider = null;
      try {
        collection?.dispose();
      } catch (error) {
        console.error("[editor] collection dispose failed", error);
      }
      collection = null;
    };

    try {
      const schema = new Schema().register(AffineSchemas);
      collection = new DocCollection({
        schema,
        id: `cline-${docId}`,
        blobSources: { main: blobSource },
      });
      collection.meta.initialize();
      collection.start();
      const created = collection.createDoc({ id: docId });
      const doc = (readOnly ? collection.getDoc(docId, { readonly: true }) : created) ?? created;
      if (!doc) return teardown;

      provider = new HocuspocusProvider({
        url: process.env.NEXT_PUBLIC_SYNC_URL || "ws://localhost:1234/ws",
        name: docChannelName(docId),
        document: doc.spaceDoc,
        awareness: doc.awarenessStore.awareness,
        token: async () => {
          const response = await fetch("/api/realtime/token");
          if (!response.ok) return "";
          const body = (await response.json()) as { token?: string };
          return body.token ?? "";
        },
        onSynced(data) {
          const state = typeof data === "object" && data && "state" in data ? Boolean(data.state) : true;
          if (!state || disposed) return;
          synced = true;
          window.clearTimeout(timer);
          queueMicrotask(() => {
            if (disposed || mounted) return;
            seedPage(doc, initialTextRef.current, (converted) => {
              finishMount(doc);
              if (converted && !readOnly) persistConverted(docId, doc);
            });
          });
        },
        onStatus(data) {
          const status = typeof data === "object" && data && "status" in data ? String(data.status) : "";
          if (mounted || synced || status !== "disconnected") return;
          setBanner(initialTextRef.current.trim() ? "Reconnecting. The last saved text stays visible." : "Reconnecting to the document.");
        },
      });

      timer = window.setTimeout(() => {
        if (disposed || mounted || synced) return;
        setBanner(initialTextRef.current.trim() ? "Offline. Showing the last saved text until sync reconnects." : "Offline. The editor will open when sync reconnects.");
      }, 3500);

      let editTimer = 0;
      const onDocUpdate = () => {
        if (disposed || readOnly || !synced || ownerTypeRef.current !== "doc") return;
        if (!hostRef.current?.contains(document.activeElement)) return;
        window.clearTimeout(editTimer);
        editTimer = window.setTimeout(() => {
          if (!disposed) captureDocEdited(docId);
        }, 1500);
      };
      doc.spaceDoc.on("update", onDocUpdate);
      stopEdit = () => {
        window.clearTimeout(editTimer);
        doc.spaceDoc.off("update", onDocUpdate);
      };

      return teardown;
    } catch (error) {
      setBanner(error instanceof Error ? error.message : "Editor failed to start");
      return teardown;
    }
  }, [docId, readOnly]);

  useEffect(() => {
    if (!readOnly) return;
    const root = hostRef.current;
    if (!root) return;
    let busy = false;
    const observer = new MutationObserver(() => {
      if (!busy) paint();
    });
    function paint() {
      if (!root || busy) return;
      const pending = root.textContent ?? "";
      if (!/\p{Extended_Pictographic}|:[a-z0-9_]+:/u.test(pending)) return;
      busy = true;
      observer.disconnect();
      twemoji.parse(root, {
        base: TWEMOJI_ASSET_BASE,
        folder: "svg",
        ext: ".svg",
        className: "emoji",
      });
      replaceShortcodes(root, emojisRef.current, animatedRef.current);
      observer.observe(root, { childList: true, subtree: true, characterData: true });
      busy = false;
    }
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    paint();
    return () => observer.disconnect();
  }, [docId, readOnly]);

  return (
    <div className="relative">
      {banner ? <p className="mb-3 rounded-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground">{banner}</p> : null}
      <div ref={hostRef} />
      {diagramRoot && selectedBlock ? (
        <BlockActions
          root={diagramRoot}
          blockId={selectedBlock}
          readOnly={readOnly}
          onCommand={(command) => {
            if (command.kind === "copy-link") {
              const url = `${window.location.origin}${window.location.pathname}#${selectedBlock}`;
              void navigator.clipboard?.writeText(url);
              window.location.hash = selectedBlock;
              return;
            }
            const doc = docRef.current;
            if (!doc || readOnly) return;
            applyBlockCommand(doc, selectedBlock, command);
          }}
        />
      ) : null}
      {diagramRoot && (diagrams.length > 0 || tables.length > 0) ? <RichBlockPreviews root={diagramRoot} diagrams={diagrams} tables={tables} /> : null}
    </div>
  );
}
