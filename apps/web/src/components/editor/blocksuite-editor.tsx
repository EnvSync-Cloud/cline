"use client";

import { publishBlockSelection } from "@/components/docs/doc-events";
import { ConfigExtension } from "@blocksuite/block-std";
import { AffineSchemas, LinkedWidgetUtils, PageEditorBlockSpecs } from "@blocksuite/blocks";
import { effects as registerBlocks } from "@blocksuite/blocks/effects";
import { effects as registerPresets } from "@blocksuite/presets/effects";
import { AffineEditorContainer } from "@blocksuite/presets";
import { DocCollection, Schema, Text, type Doc } from "@blocksuite/store";
import type { BlobSource } from "@blocksuite/sync";
import { docChannelName } from "@cline/helpers/channels";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { html } from "lit";
import { useEffect, useRef, useState } from "react";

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

function seedPage(doc: Doc, text: string, done: () => void) {
  doc.load(() => {
    if (!doc.root) {
      const pageId = doc.addBlock("affine:page", {});
      doc.addBlock("affine:surface", {}, pageId);
      const noteId = doc.addBlock("affine:note", {}, pageId);
      doc.addBlock("affine:paragraph", text.trim() ? { text: new Text(text) } : {}, noteId);
    }
    done();
  });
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

function watchSelection(editor: AffineEditorContainer, docId: string, doc: Doc) {
  let frames = 0;
  const attach = () => {
    const host = editor.host as { selection?: { slots: { changed: { on(cb: (selections: { type: string; blockId?: string; from?: { blockId?: string } }[]) => void): void } } } } | null;
    if (!host?.selection) {
      if (frames++ < 40) requestAnimationFrame(attach);
      return;
    }
    const publish = (blockId: string, open = false) => {
      const excerpts = excerptsOf(doc);
      publishBlockSelection({ docId, blockId, excerpt: excerpts[blockId] ?? "", excerpts, open });
    };
    host.selection.slots.changed.on((selections) => {
      const text = selections.find((selection) => selection.type === "text");
      const block = selections.find((selection) => selection.type === "block");
      const blockId = text?.from?.blockId || text?.blockId || block?.blockId;
      if (!blockId) return;
      publish(blockId);
    });
    publishBlockSelection({ docId, blockId: "", excerpt: "", excerpts: excerptsOf(doc) });
  };
  attach();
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
  const containerRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    let disposed = false;
    let provider: HocuspocusProvider | null = null;
    let collection: DocCollection | null = null;
    let mounted = false;
    let synced = false;
    let timer = 0;

    const blobSource: BlobSource = {
      name: "r2",
      readonly: readOnly,
      async get(key) {
        const response = await fetch(`/api/uploads/blob?key=${encodeURIComponent(key)}`);
        if (!response.ok) return null;
        return response.blob();
      },
      async set(_key, value) {
        const response = await fetch("/api/uploads/presign", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            contentType: value.type || "application/octet-stream",
            ownerType: ownerTypeRef.current,
            ownerId: ownerIdRef.current,
            byteSize: value.size,
          }),
        });
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error || "Could not prepare the upload");
        }
        const payload = (await response.json()) as { uploadUrl: string; objectKey: string };
        const uploaded = await fetch(payload.uploadUrl, {
          method: "PUT",
          body: value,
          headers: { "content-type": value.type || "application/octet-stream" },
        });
        if (!uploaded.ok) throw new Error("Upload to object storage failed");
        return payload.objectKey;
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
        const editor = document.createElement("affine-editor-container") as AffineEditorContainer;
        if (!customElements.get("editor-host")) throw new Error("The document editor did not register.");
        editor.pageSpecs = [...PageEditorBlockSpecs, mentionExtension(mentionsRef.current, doc.collection)];
        editor.mode = "page";
        editor.doc = doc;
        editor.autofocus = !readOnly;
        root.append(editor);
        mounted = true;
        setBanner(null);
        watchSelection(editor, docId, doc);
        const text = plainText(doc);
        if (text || synced) onLiveRef.current?.();
      } catch (error) {
        root.textContent = error instanceof Error ? error.message : "Editor failed to start";
      }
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
      if (!doc) return;

      provider = new HocuspocusProvider({
        url: process.env.NEXT_PUBLIC_SYNC_URL || "ws://localhost:1234",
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
            seedPage(doc, initialTextRef.current, () => finishMount(doc));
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

      return () => {
        disposed = true;
        window.clearTimeout(timer);
        provider?.destroy();
        collection?.dispose();
        root.replaceChildren();
      };
    } catch (error) {
      root.textContent = error instanceof Error ? error.message : "Editor failed to start";
      return () => {
        disposed = true;
        provider?.destroy();
        collection?.dispose();
      };
    }
  }, [docId, readOnly]);

  return (
    <div className="relative">
      {banner ? <p className="mb-3 rounded-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground">{banner}</p> : null}
      <div ref={containerRef} />
    </div>
  );
}
