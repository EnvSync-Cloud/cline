"use client";

import { useState } from "react";
import { updateDocTitleAction } from "@/lib/actions";

export function DocTitle({ id, initial }: { id: string; initial: string }) {
  const [title, setTitle] = useState(initial);
  return (
    <input
      value={title}
      aria-label="Document title"
      onChange={(event) => setTitle(event.target.value)}
      onBlur={() => {
        if (title.trim() && title !== initial) void updateDocTitleAction(id, title.trim());
      }}
      className="w-full bg-transparent text-xl font-medium outline-none"
    />
  );
}
