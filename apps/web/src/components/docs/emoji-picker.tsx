"use client";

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
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState("");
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
        className={size === "lg" ? "text-5xl leading-none" : "px-0.5 text-base leading-none"}
      >
        {children ?? value}
      </button>
      {open ? (
        <div className="absolute left-0 top-full z-30 mt-1 w-56 rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-xl">
          <div className="grid grid-cols-8 gap-1">
            {DOC_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className={`rounded p-1 text-base hover:bg-accent ${emoji === value ? "bg-accent" : ""}`}
                onClick={() => {
                  onChange(emoji);
                  setOpen(false);
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
          <form
            className="mt-2 flex gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              const icon = custom.trim();
              if (!icon) return;
              onChange(icon);
              setCustom("");
              setOpen(false);
            }}
          >
            <input
              value={custom}
              onChange={(event) => setCustom(event.target.value)}
              placeholder="Paste emoji"
              className="h-7 min-w-0 flex-1 rounded border border-border bg-background px-2 text-xs outline-none"
            />
            <button type="submit" className="rounded bg-primary px-2 text-[11px] text-primary-foreground">
              Set
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
