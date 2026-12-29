"use client";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@cline/ui";
import { ArrowDown, ArrowUp, Copy, GripVertical, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

const TURNS = [
  ["text", "Text"],
  ["h1", "Heading 1"],
  ["h2", "Heading 2"],
  ["h3", "Heading 3"],
  ["quote", "Quote"],
  ["bulleted", "Bulleted list"],
  ["numbered", "Numbered list"],
] as const;

export type BlockTurn = (typeof TURNS)[number][0];

export type BlockCommand =
  | { kind: "turn"; into: BlockTurn }
  | { kind: "duplicate" }
  | { kind: "delete" }
  | { kind: "move"; direction: "up" | "down" }
  | { kind: "copy-link" };

export function BlockActions({
  root,
  blockId,
  readOnly,
  onCommand,
}: {
  root: HTMLElement;
  blockId: string;
  readOnly: boolean;
  onCommand: (command: BlockCommand) => void;
}) {
  const [box, setBox] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    const block = root.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(blockId)}"]`);
    if (!block) {
      setBox(null);
      return;
    }
    const place = () => {
      const rect = block.getBoundingClientRect();
      const parent = root.getBoundingClientRect();
      setBox({ top: rect.top - parent.top, left: rect.left - parent.left });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(block);
    window.addEventListener("scroll", place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", place, true);
    };
  }, [root, blockId]);

  if (!box) return null;

  return (
    <div className="absolute z-20 -translate-x-7" style={{ top: box.top, left: box.left }}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Block actions"
            className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground opacity-70 transition-opacity hover:bg-accent hover:text-foreground hover:opacity-100 data-[state=open]:opacity-100"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-52">
          {TURNS.map(([id, label]) => (
            <DropdownMenuItem key={id} disabled={readOnly} onSelect={() => onCommand({ kind: "turn", into: id })}>
              Turn into {label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => onCommand({ kind: "copy-link" })}>
            <Copy className="mr-2 h-3.5 w-3.5" />
            Copy link to block
          </DropdownMenuItem>
          <DropdownMenuItem disabled={readOnly} onSelect={() => onCommand({ kind: "duplicate" })}>
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem disabled={readOnly} onSelect={() => onCommand({ kind: "move", direction: "up" })}>
            <ArrowUp className="mr-2 h-3.5 w-3.5" />
            Move up
          </DropdownMenuItem>
          <DropdownMenuItem disabled={readOnly} onSelect={() => onCommand({ kind: "move", direction: "down" })}>
            <ArrowDown className="mr-2 h-3.5 w-3.5" />
            Move down
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={readOnly} className="text-red-300 focus:text-red-200" onSelect={() => onCommand({ kind: "delete" })}>
            <Trash2 className="mr-2 h-3.5 w-3.5" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
