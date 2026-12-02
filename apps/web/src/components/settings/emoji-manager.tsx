"use client";

import { createCustomEmojiAction, deleteCustomEmojiAction } from "@/lib/actions";
import { uploadWorkspaceImage } from "@/lib/upload-image";
import { MAX_CUSTOM_EMOJI_BYTES } from "@cline/config";
import type { CustomEmojiRecord } from "@cline/db";
import { AlertDialog, cn, toast } from "@cline/ui";
import { Plus, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";
import { RowMenu, SettingsEmpty, SettingsList, SettingsShell, settingsGhostButtonClass } from "./settings-kit";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Could not save.";
}

export function EmojiManager({ initial }: { initial: CustomEmojiRecord[] }) {
  const [emojis, setEmojis] = useState(initial);
  const [shortcode, setShortcode] = useState("");
  const [pending, setPending] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    if (file.size > MAX_CUSTOM_EMOJI_BYTES) {
      toast("Emoji is too large", "Use an image that is 128KB or smaller.");
      return;
    }
    if (!shortcode.trim()) {
      toast("Add a shortcode first");
      return;
    }
    setPending(true);
    try {
      const mediaId = await uploadWorkspaceImage(file, "emoji");
      const created = await createCustomEmojiAction({ shortcode, mediaId });
      setEmojis((current) => [...current, created].sort((a, b) => a.shortcode.localeCompare(b.shortcode)));
      setShortcode("");
      setAdding(false);
      toast("Emoji added");
    } catch (error) {
      toast("Could not add the emoji", messageOf(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <SettingsShell
      title="Emojis"
      description="Custom workspace emoji. Use them as :shortcode: in comments, descriptions and icons."
      actions={
        !adding ? (
          <button type="button" className={settingsPrimaryButtonClass} onClick={() => setAdding(true)}>
            <Plus /> Add emoji
          </button>
        ) : null
      }
    >
      {adding ? (
        <form
          className="flex items-center gap-2 rounded-[8px] border border-line-strong bg-surface-raised p-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!shortcode.trim()) return;
            fileRef.current?.click();
          }}
        >
          <div className={cn(settingsInputClass, "flex flex-1 items-center gap-0 px-0 focus-within:border-[#5e6ad2]")}>
            <span className="pl-2.5 text-ink-faint">:</span>
            <input autoFocus value={shortcode} onChange={(event) => setShortcode(event.target.value.replace(/[^a-z0-9_+-]/gi, "_").toLowerCase())} placeholder="party_parrot" aria-label="Shortcode" disabled={pending} className="h-full min-w-0 flex-1 bg-transparent font-mono text-[12px] outline-none" />
            <span className="pr-2.5 text-ink-faint">:</span>
          </div>
          <input
            ref={fileRef}
            type="file"
            hidden
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void upload(file);
            }}
          />
          <button type="button" className={settingsGhostButtonClass} onClick={() => setAdding(false)}>
            Cancel
          </button>
          <button type="submit" className={settingsPrimaryButtonClass} disabled={pending || !shortcode.trim()}>
            <Upload /> {pending ? "Uploading…" : "Upload image"}
          </button>
        </form>
      ) : null}
      <SettingsList>
        {emojis.length === 0 ? (
          <SettingsEmpty title="No custom emoji yet" description="Upload a square image up to 128KB. It becomes available everywhere as :shortcode:." />
        ) : (
          emojis.map((emoji) => (
            <div key={emoji.id} className="group flex h-[44px] items-center gap-3 border-t border-surface-hover px-3 first:border-t-0 hover:bg-white/[0.02]">
              <img src={`/api/media/${emoji.mediaId}`} alt="" className="h-5 w-5 object-contain" />
              <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink">:{emoji.shortcode}:</span>
              <RowMenu label={`:${emoji.shortcode}: actions`} actions={[{ label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => setRemoveId(emoji.id) }]} />
            </div>
          ))
        )}
      </SettingsList>
      <AlertDialog
        open={removeId !== null}
        onOpenChange={(open) => { if (!open) setRemoveId(null); }}
        title="Delete emoji"
        description="Existing :shortcode: text will stop rendering as an image."
        confirmLabel="Delete"
        destructive
        pending={pending}
        onConfirm={() => {
          if (!removeId) return;
          setPending(true);
          void deleteCustomEmojiAction(removeId)
            .then(() => {
              setEmojis((current) => current.filter((emoji) => emoji.id !== removeId));
              setRemoveId(null);
              toast("Emoji deleted");
            })
            .catch((error: unknown) => toast("Could not delete", messageOf(error)))
            .finally(() => setPending(false));
        }}
      />
    </SettingsShell>
  );
}