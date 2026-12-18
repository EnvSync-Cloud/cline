"use client";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@cline/ui";
import { Download, EyeOff, Globe, LayoutTemplate, Link2, MoreHorizontal, Pencil, Trash2, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { publishDocAction, unpublishDocAction } from "@/lib/actions";

const ITEM = "h-8 gap-2.5 rounded-md px-2 text-[13px] text-ink focus:bg-line focus:text-ink [&>svg]:h-3.5 [&>svg]:w-3.5 [&>svg]:shrink-0 [&>svg]:text-ink-faint focus:[&>svg]:text-ink";
const DIVIDER = "mx-0 my-1 bg-line";

/** Rebuilds a markdown file from the live editor DOM, falling back to the saved plain text. */
function documentMarkdown(title: string, plainText: string): string {
  const lines: string[] = [`# ${title}`, ""];
  const blocks = Array.from(document.querySelectorAll<HTMLElement>("[data-editor-root] affine-paragraph, [data-editor-root] affine-list"));
  for (const block of blocks) {
    const text = (block.querySelector("rich-text")?.textContent ?? "").replace(/[\u200b\ufeff]/g, "").trim();
    if (!text) continue;
    const level = /\bh([1-6])\b/.exec(block.querySelector(".affine-paragraph-rich-text-wrapper")?.className ?? "")?.[1];
    if (block.tagName === "AFFINE-LIST") lines.push(`- ${text}`);
    else lines.push(level ? `${"#".repeat(Number(level) + 1)} ${text}` : text, "");
  }
  return blocks.length > 0 ? `${lines.join("\n").trim()}\n` : `${lines.join("\n")}${plainText}\n`;
}

function save(filename: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DocActionsMenu({
  docId,
  title,
  plainText,
  visibility,
  canEdit,
  canOwn,
  onShare,
  onSaveTemplate,
  onDelete,
}: {
  docId: string;
  title: string;
  plainText: string;
  visibility: "internal" | "public";
  canEdit: boolean;
  canOwn: boolean;
  onShare: () => void;
  onSaveTemplate: () => void;
  onDelete: () => void;
}) {
  const router = useRouter();
  const later = (run: () => void) => window.setTimeout(run, 60);
  const groups: ReactNode[][] = [
    [
      canEdit ? (
        <DropdownMenuItem
          key="rename"
          className={ITEM}
          onSelect={() =>
            later(() => {
              const input = document.querySelector<HTMLInputElement>("input[aria-label='Document title']");
              input?.focus();
              input?.select();
            })
          }
        >
          <Pencil />
          Rename…
        </DropdownMenuItem>
      ) : null,
      canOwn ? (
        <DropdownMenuItem key="share" className={ITEM} onSelect={() => later(onShare)}>
          <UserPlus />
          Share…
        </DropdownMenuItem>
      ) : null,
      <DropdownMenuItem key="copy" className={ITEM} onSelect={() => void navigator.clipboard?.writeText(`${window.location.origin}/docs/${docId}`)}>
        <Link2 />
        Copy link
      </DropdownMenuItem>,
    ],
    [
      canEdit ? (
        <DropdownMenuItem key="template" className={ITEM} onSelect={() => later(onSaveTemplate)}>
          <LayoutTemplate />
          Save as template
        </DropdownMenuItem>
      ) : null,
      <DropdownMenuItem key="download" className={ITEM} onSelect={() => save(`${title.trim() || "Untitled"}.md`, documentMarkdown(title, plainText))}>
        <Download />
        Download
      </DropdownMenuItem>,
    ],
    [
      canEdit && visibility === "internal" ? (
        <DropdownMenuItem key="publish" className={ITEM} onSelect={() => void publishDocAction(docId).then(() => router.refresh())}>
          <Globe />
          Publish
        </DropdownMenuItem>
      ) : null,
      canEdit && visibility === "public" ? (
        <DropdownMenuItem key="unpublish" className={ITEM} onSelect={() => void unpublishDocAction(docId).then(() => router.refresh())}>
          <EyeOff />
          Unpublish
        </DropdownMenuItem>
      ) : null,
      canOwn ? (
        <DropdownMenuItem key="delete" className={`${ITEM} text-red-300 focus:text-red-200`} onSelect={() => later(onDelete)}>
          <Trash2 />
          Delete
        </DropdownMenuItem>
      ) : null,
    ],
  ]
    .map((group) => group.filter(Boolean))
    .filter((group) => group.length > 0);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Document actions"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-muted outline-none transition-colors hover:bg-line hover:text-ink focus-visible:bg-line data-[state=open]:bg-line data-[state=open]:text-ink"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        sideOffset={6}
        className="w-60 rounded-lg border-line-strong bg-surface-overlay p-1 text-ink shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        {groups.map((group, index) => (
          <div key={index}>
            {index > 0 ? <DropdownMenuSeparator className={DIVIDER} /> : null}
            {group}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
