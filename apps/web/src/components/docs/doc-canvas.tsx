"use client";

import { useState } from "react";
import { BlockSuiteWrapper } from "@/components/editor/blocksuite-wrapper";
import type { EditorMention } from "@/components/editor/blocksuite-editor";

export function DocCanvas({
  docId,
  plainText,
  readOnly,
  mentions,
}: {
  docId: string;
  plainText: string;
  readOnly: boolean;
  mentions: EditorMention[];
}) {
  const [live, setLive] = useState(false);
  return (
    <div className="mt-8">
      {!live && plainText.trim() ? (
        <article className="max-w-2xl whitespace-pre-wrap text-[15px] leading-7 text-foreground/90">{plainText}</article>
      ) : null}
      {!live && !plainText.trim() ? <p className="text-sm text-muted-foreground">Start writing below.</p> : null}
      <div className={live ? "mt-2" : "mt-6"}>
        <BlockSuiteWrapper
          docId={docId}
          ownerType="doc"
          ownerId={docId}
          readOnly={readOnly}
          initialText={plainText}
          mentions={mentions}
          onLive={() => setLive(true)}
        />
      </div>
    </div>
  );
}
