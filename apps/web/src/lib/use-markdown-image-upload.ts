"use client";

import type { MediaOwnerType } from "@cline/config";
import { useCallback, useRef, useState, type ClipboardEvent, type DragEvent, type RefObject } from "react";
import { uploadMediaFile } from "./upload-file";

function imageFiles(list: FileList | null | undefined): File[] {
  return Array.from(list ?? []).filter((file) => file.type.startsWith("image/"));
}

function hasFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

function altFor(file: File): string {
  const base = (file.name || "image").replace(/\.[a-z0-9]+$/i, "").replace(/[[\]()\n]/g, " ").trim();
  return base || "image";
}

/**
 * Lets a markdown `<textarea>` accept pasted or dropped images. A placeholder is inserted at the caret
 * straight away, the file is uploaded through the upload API, then the placeholder becomes
 * `![alt](/api/media/<id>)`. Plain text and HTML pastes are left to the browser.
 */
export function useMarkdownImageUpload({
  areaRef,
  setValue,
  ownerType,
  ownerId,
  onSettled,
}: {
  areaRef: RefObject<HTMLTextAreaElement | null>;
  setValue: (next: string | ((current: string) => string)) => void;
  ownerType: MediaOwnerType;
  ownerId: string;
  /** Runs after each upload finishes, once the placeholder has been replaced. */
  onSettled?: () => void;
}) {
  const settledRef = useRef(onSettled);
  settledRef.current = onSettled;
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const counter = useRef(0);

  const insert = useCallback(
    (files: File[]) => {
      const el = areaRef.current;
      if (!el || files.length === 0) return;
      setError(null);
      const items = files.map((file) => ({ file, token: `![Uploading ${altFor(file)} ${++counter.current}…]()` }));
      const value = el.value;
      const start = el.selectionStart ?? value.length;
      const end = el.selectionEnd ?? start;
      const before = value.slice(0, start);
      const after = value.slice(end);
      const lead = before && !before.endsWith("\n") ? "\n" : "";
      const trail = after && !after.startsWith("\n") ? "\n" : "";
      const inserted = items.map((item) => item.token).join("\n");
      setValue(`${before}${lead}${inserted}${trail}${after}`);
      const caret = (before + lead + inserted).length + (trail ? 1 : 0);
      requestAnimationFrame(() => {
        const current = areaRef.current;
        if (!current) return;
        current.focus();
        current.setSelectionRange(caret, caret);
      });
      for (const { file, token } of items) {
        setUploading((count) => count + 1);
        void uploadMediaFile(file, { ownerType, ownerId })
          .then((media) => setValue((current) => current.replace(token, `![${altFor(file)}](${media.url})`)))
          .catch((cause) => {
            setValue((current) => current.replace(new RegExp(`\\n?${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`), ""));
            setError(cause instanceof Error ? cause.message : "Could not upload the image");
          })
          .finally(() => {
            setUploading((count) => Math.max(0, count - 1));
            window.setTimeout(() => settledRef.current?.(), 0);
          });
      }
    },
    [areaRef, ownerId, ownerType, setValue],
  );

  const onPaste = useCallback(
    (event: ClipboardEvent<HTMLTextAreaElement>) => {
      const files = imageFiles(event.clipboardData?.files);
      if (files.length === 0) return;
      // A copied spreadsheet cell carries both text and a bitmap; keep the text in that case.
      if (event.clipboardData.getData("text/plain")) return;
      event.preventDefault();
      insert(files);
    },
    [insert],
  );

  const onDrop = useCallback(
    (event: DragEvent<HTMLTextAreaElement>) => {
      setDragging(false);
      const files = imageFiles(event.dataTransfer?.files);
      if (files.length === 0) return;
      event.preventDefault();
      insert(files);
    },
    [insert],
  );

  const onDragOver = useCallback((event: DragEvent<HTMLTextAreaElement>) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    setDragging(true);
  }, []);

  const onDragLeave = useCallback(() => setDragging(false), []);

  return { handlers: { onPaste, onDrop, onDragOver, onDragLeave }, dragging, uploading, error };
}
