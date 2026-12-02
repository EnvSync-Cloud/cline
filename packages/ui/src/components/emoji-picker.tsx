"use client";

import { EmojiPicker as Frimousse } from "frimousse";
import { cn } from "../cn";
import { Emoji, type EmojiCustom } from "./emoji";

export function EmojiPicker({
  onSelect,
  custom = [],
  className,
}: {
  onSelect: (value: string) => void;
  custom?: EmojiCustom[];
  className?: string;
}) {
  return (
    <Frimousse.Root
      className={cn("flex h-80 w-72 flex-col overflow-hidden rounded-md bg-popover text-popover-foreground", className)}
      onEmojiSelect={(emoji) => onSelect(emoji.emoji)}
    >
      <div className="flex items-center gap-1 border-b border-border p-2">
        <Frimousse.Search
          className="h-7 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs outline-none placeholder:text-muted-foreground"
          placeholder="Search emoji"
        />
        <Frimousse.SkinTone emoji="👋">
          {({ skinTone, setSkinTone, skinToneVariations }) => {
            const index = Math.max(0, skinToneVariations.findIndex((item) => item.skinTone === skinTone));
            const current = skinToneVariations[index] ?? skinToneVariations[0];
            return (
              <button
                type="button"
                aria-label="Skin tone"
                className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-accent"
                onClick={() => {
                  const next = skinToneVariations[(index + 1) % skinToneVariations.length];
                  if (next) setSkinTone(next.skinTone);
                }}
              >
                {current ? <Emoji value={current.emoji} /> : null}
              </button>
            );
          }}
        </Frimousse.SkinTone>
      </div>
      {custom.length > 0 ? (
        <div className="border-b border-border px-2 py-2">
          <p className="mb-1 text-[11px] text-muted-foreground">Custom</p>
          <div className="flex max-h-16 flex-wrap gap-1 overflow-y-auto">
            {custom.map((emoji) => (
              <button
                key={emoji.shortcode}
                type="button"
                title={`:${emoji.shortcode}:`}
                className="flex h-7 w-7 items-center justify-center rounded hover:bg-accent"
                onClick={() => onSelect(`:${emoji.shortcode}:`)}
              >
                <img src={emoji.src} alt={emoji.shortcode} className="h-4 w-4" />
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <Frimousse.Viewport className="relative min-h-0 flex-1 outline-none">
        <Frimousse.Loading className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">Loading…</Frimousse.Loading>
        <Frimousse.Empty className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">No emoji found.</Frimousse.Empty>
        <Frimousse.List
          className="select-none pb-2"
          components={{
            CategoryHeader: ({ category, ...props }) => (
              <div className="bg-popover px-2 pb-1 pt-2 text-[11px] text-muted-foreground" {...props}>
                {category.label}
              </div>
            ),
            Row: ({ children, ...props }) => (
              <div className="flex scroll-my-1 px-1" {...props}>
                {children}
              </div>
            ),
            Emoji: ({ emoji, ...props }) => (
              <button type="button" className="flex h-8 w-8 items-center justify-center rounded-md text-base data-[active]:bg-accent" {...props}>
                <Emoji value={emoji.emoji} />
              </button>
            ),
          }}
        />
      </Frimousse.Viewport>
    </Frimousse.Root>
  );
}