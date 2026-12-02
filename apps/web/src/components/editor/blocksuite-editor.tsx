"use client";

import { docChannelName } from "@cline/helpers/channels";
import { AffineSchemas } from "@blocksuite/blocks";
import { effects as registerBlocks } from "@blocksuite/blocks/effects";
import { effects as registerPresets } from "@blocksuite/presets/effects";
import { AffineEditorContainer } from "@blocksuite/presets";
import { DocCollection, Schema, Text, type Doc } from "@blocksuite/store";
import type { BlobSource } from "@blocksuite/sync";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { useEffect, useRef, useState } from "react";
import "@toeverything/theme/style.css";

function ensureEffects() {
  if (customElements.get("editor-host") && customElements.get("affine-paragraph") && customElements.get("affine-editor-container")) return;
  const define = customElements.define.bind(customElements);
  customElements.define = ((name: string, constructor: CustomElementConstructor, options?: ElementDefinitionOptions) => {
    if (customElements.get(name)) return;
    define(name, constructor, options);
  }) as typeof customElements.define;
  try {
    // Preset effects only register the editor shell. Block views, including
    // editor-host, are constructed with `new` and must be registered first.
    registerBlocks();
    registerPresets();
  } finally {
    customElements.define = define;
  }
}

function createEditor() {
  ensureEffects();
  const editor = document.createElement("affine-editor-container") as AffineEditorContainer;
  return editor;
}

type BlockNode = {
  id: string;
  flavour: string;
  text?: { toString(): string; insert(index: number, value: string): void };
  children?: BlockNode[];
};

function walk(node: BlockNode | null | undefined, visit: (node: BlockNode) => void) {
  if (!node) return;
  visit(node);
  node.children?.forEach((child) => walk(child, visit));
}

function initPage(doc: Doc, text: string) {
  doc.load(() => {
    if (!doc.root) {
      const pageId = doc.addBlock("affine:page", {});
      doc.addBlock("affine:surface", {}, pageId);
      const noteId = doc.addBlock("affine:note", {}, pageId);
      doc.addBlock("affine:paragraph", text ? { text: new Text(text) } : {}, noteId);
      return;
    }
    if (!text.trim()) return;
    let filled = false;
    walk(doc.root as unknown as BlockNode, (node) => {
      if (filled || node.flavour !== "affine:paragraph" || !node.text) return;
      if (node.text.toString().trim()) {
        filled = true;
        return;
      }
      node.text.insert(0, text);
      filled = true;
    });
  });
}

export type EditorMention = { id: string; label: string; kind: "person" | "doc" | "issue" };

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
  const docRef = useRef<Doc | null>(null);
  const onLiveRef = useRef(onLive);
  onLiveRef.current = onLive;
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState("");
  const [mentionTab, setMentionTab] = useState<"all" | "issue" | "doc" | "person">("all");
  const [notify, setNotify] = useState(true);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    let disposed = false;
    let provider: HocuspocusProvider | null = null;
    let collection: DocCollection | null = null;
    let mounted = false;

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
            ownerType,
            ownerId,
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

    const mount = (doc: Doc) => {
      if (disposed || mounted) return;
      try {
        initPage(doc, initialText);
        if (!doc.root) return;
        const editor = createEditor();
        if (!customElements.get("editor-host")) {
          throw new Error("The document editor did not register.");
        }
        editor.mode = "page";
        editor.doc = doc;
        editor.autofocus = !readOnly;
        root.append(editor);
        mounted = true;
        window.setTimeout(() => onLiveRef.current?.(), 0);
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
      docRef.current = doc;
      mount(doc);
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
        onSynced() {
          mount(doc);
        },
      });
      const fallback = window.setTimeout(() => mount(doc), 2000);
      return () => {
        disposed = true;
        window.clearTimeout(fallback);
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
  }, [docId, initialText, ownerId, ownerType, readOnly]);

  function insertMention(label: string) {
    const doc = docRef.current;
    if (!doc || readOnly) return;
    const root = doc.root as { id: string; children?: { id: string; flavour: string }[] } | null;
    const note = root?.children?.find((child) => child.flavour === "affine:note") ?? root;
    if (!note) return;
    doc.addBlock("affine:paragraph", { text: new Text(label) }, note.id);
    setMentionOpen(false);
    setMentionQuery("");
  }

  const shown = mentions.filter((item) => {
    if (mentionTab !== "all" && item.kind !== mentionTab) return false;
    return item.label.toLowerCase().includes(mentionQuery.trim().toLowerCase());
  });

  return (
    <div className="relative min-h-[280px]">
      {mentions.length > 0 ? (
        <div className="mb-3 flex items-center gap-2">
          <button
            type="button"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-xs text-muted-foreground"
            onClick={() => setMentionOpen((open) => !open)}
          >
            @ Mention
          </button>
          {mentionOpen ? (
            <div className="absolute left-0 top-9 z-20 w-80 overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-xl">
              <div className="flex gap-1 border-b border-border px-2 py-2 text-xs">
                {(["all", "issue", "doc", "person"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setMentionTab(tab)}
                    className={`rounded-full px-2 py-1 capitalize ${mentionTab === tab ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    {tab === "issue" ? "Tasks" : tab === "doc" ? "Docs" : tab === "person" ? "People" : "All"}
                  </button>
                ))}
              </div>
              <input
                value={mentionQuery}
                onChange={(event) => setMentionQuery(event.target.value)}
                placeholder="Search people, docs, tasks"
                className="w-full border-b border-border bg-transparent px-3 py-2 text-sm outline-none"
              />
              <div className="max-h-64 overflow-y-auto py-1">
                {shown.length === 0 ? <p className="px-3 py-3 text-xs text-muted-foreground">Nothing matches.</p> : null}
                {shown.map((item) => (
                  <button
                    key={`${item.kind}-${item.id}`}
                    type="button"
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-accent"
                    onClick={() => insertMention(item.kind === "person" ? `@${item.label}` : item.label)}
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/20 text-[10px] font-medium text-primary">
                      {item.label.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </button>
                ))}
              </div>
              <label className="flex items-center justify-between border-t border-border px-3 py-2 text-xs text-muted-foreground">
                Notify mentioned person
                <input type="checkbox" checked={notify} onChange={(event) => setNotify(event.target.checked)} />
              </label>
            </div>
          ) : null}
        </div>
      ) : null}
      <div ref={containerRef} className="min-h-[280px]" />
    </div>
  );
}
