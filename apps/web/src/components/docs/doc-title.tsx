"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { updateDocIconAction, updateDocTitleAction } from "@/lib/actions";
import { useRouter } from "next/navigation";
import { EmojiPicker, pageIcon } from "./emoji-picker";

export function DocTitle({ id, initial, icon, readOnly = false }: { id: string; initial: string; icon?: string | null; readOnly?: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState(initial);
  const field = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const node = field.current;
    if (!node) return;
    node.style.height = "0px";
    node.style.height = `${node.scrollHeight}px`;
  }, [title]);

  return (
    <div>
      <EmojiPicker
        value={pageIcon(icon)}
        label={initial}
        size="lg"
        readOnly={readOnly}
        onChange={(next) => {
          void updateDocIconAction(id, next).then(() => router.refresh());
        }}
      />
      <textarea
        ref={field}
        value={title}
        readOnly={readOnly}
        rows={1}
        aria-label="Document title"
        onChange={(event) => setTitle(event.target.value)}
        onBlur={(event) => {
          const next = event.currentTarget.value.trim();
          if (next && next !== initial) void updateDocTitleAction(id, next);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        className="mt-3 w-full resize-none overflow-hidden bg-transparent text-[40px] font-semibold leading-[1.15] tracking-tight text-foreground outline-none placeholder:text-muted-foreground/40"
        placeholder="Untitled"
      />
    </div>
  );
}
