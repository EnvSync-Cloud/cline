"use client";

import { docChannelName } from "@cline/helpers/channels";
import { AffineSchemas } from "@blocksuite/blocks";
import { effects } from "@blocksuite/presets/effects";
import { AffineEditorContainer } from "@blocksuite/presets";
import { DocCollection, Schema, type Doc } from "@blocksuite/store";
import type { BlobSource } from "@blocksuite/sync";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { useEffect, useRef } from "react";
import "@toeverything/theme/style.css";

let effectsReady = false;

function ensureEffects() {
  if (effectsReady) return;
  effects();
  effectsReady = true;
}

function initPage(doc: Doc) {
  doc.load(() => {
    if (doc.root) return;
    const pageId = doc.addBlock("affine:page", {});
    doc.addBlock("affine:surface", {}, pageId);
    const noteId = doc.addBlock("affine:note", {}, pageId);
    doc.addBlock("affine:paragraph", {}, noteId);
  });
}

export function BlockSuiteEditor({
  docId,
  ownerType,
  ownerId,
  readOnly = false,
}: {
  docId: string;
  ownerType: "doc" | "issue";
  ownerId: string;
  readOnly?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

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
      initPage(doc);
      const editor = new AffineEditorContainer();
      editor.doc = doc;
      editor.autofocus = !readOnly;
      root.append(editor);
      mounted = true;
    };

    try {
      ensureEffects();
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
  }, [docId, ownerId, ownerType, readOnly]);

  return <div ref={containerRef} className="min-h-[280px]" />;
}
