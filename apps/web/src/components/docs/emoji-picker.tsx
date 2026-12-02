"use client";

import { usePreferences } from "@/components/providers/preferences-provider";
import { Emoji, EmojiPicker as GlyphPicker } from "@cline/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";

export const DOC_EMOJIS = ["📄", "📝", "📌", "✅", "💡", "🚀", "🧪", "📅", "✨", "🔥", "💬", "🎯", "📁", "📂", "🗂️", "📚", "⭐", "🏠", "🔧", "🐛", "📎", "🧠", "📦", "🧭", "🎨", "🔒"];

export function pageIcon(icon: string | null | undefined) {
  return icon || "📄";
}

export function folderIcon(icon: string | null | undefined) {
  return icon || "📁";
}

export function EmojiPicker({
  value,
  label,
  readOnly = false,
  size = "sm",
  onChange,
  children,
}: {
  value: string;
  label: string;
  readOnly?: boolean;
  size?: "sm" | "lg";
  onChange: (icon: string) => void;
  children?: ReactNode;
}) {
  const { emojis } = usePreferences();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function close(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={`Icon for ${label}`}
        disabled={readOnly}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => setOpen((current) => !current)}
        className={size === "lg" ? "text-5xl leading-none" : "inline-flex items-center px-0.5 text-base leading-none"}
      >
        {children ?? <Emoji value={value} />}
      </button>
      {open ? (
        <div className="absolute left-0 top-full z-30 mt-1 rounded-lg border border-border shadow-xl">
          <GlyphPicker
            custom={emojis}
            onSelect={(next) => {
              onChange(next);
              setOpen(false);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
