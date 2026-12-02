"use client";

import { useState } from "react";
import { updateDocIconAction, updateDocTitleAction } from "@/lib/actions";
import { useRouter } from "next/navigation";
import { EmojiPicker, pageIcon } from "./emoji-picker";

export function DocTitle({ id, initial, icon, readOnly = false }: { id: string; initial: string; icon?: string | null; readOnly?: boolean }) {
  const router = useRouter();
  const [title, setTitle] = useState(initial);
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
      <input
        value={title}
        readOnly={readOnly}
        aria-label="Document title"
        onChange={(event) => setTitle(event.target.value)}
        onBlur={() => {
          if (title.trim() && title !== initial) void updateDocTitleAction(id, title.trim());
        }}
        className="mt-2 w-full bg-transparent text-4xl font-semibold tracking-tight text-foreground outline-none"
      />
    </div>
  );
}
