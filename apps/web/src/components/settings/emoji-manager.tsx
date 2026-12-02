"use client";

import { createCustomEmojiAction, deleteCustomEmojiAction } from "@/lib/actions";
import { uploadWorkspaceImage } from "@/lib/upload-image";
import { MAX_CUSTOM_EMOJI_BYTES } from "@cline/config";
import type { CustomEmojiRecord } from "@cline/db";
import { AlertDialog, Button, Input, toast } from "@cline/ui";
import { useState } from "react";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Could not save.";
}

export function EmojiManager({ initial }: { initial: CustomEmojiRecord[] }) {
  const [emojis, setEmojis] = useState(initial);
  const [shortcode, setShortcode] = useState("");
  const [pending, setPending] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);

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
      toast("Emoji added");
    } catch (error) {
      toast("Could not add the emoji", messageOf(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-8 py-8">
      <h1 className="text-sm font-medium">Emojis</h1>
      <p className="mt-1 text-xs text-muted-foreground">Workspace emoji stored in R2. Use them as :shortcode: in comments and icons.</p>
      <form
        className="mt-6 flex flex-wrap items-end gap-2"
        onSubmit={(event) => event.preventDefault()}
      >
        <label className="text-xs text-muted-foreground">
          Shortcode
          <Input value={shortcode} onChange={(event) => setShortcode(event.target.value)} placeholder="party_parrot" className="mt-1 w-48" disabled={pending} />
        </label>
        <Input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="max-w-xs text-xs"
          disabled={pending}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void upload(file);
          }}
        />
      </form>
      <ul className="mt-6 flex flex-col gap-2">
        {emojis.length === 0 ? <li className="text-xs text-muted-foreground">No custom emoji yet.</li> : null}
        {emojis.map((emoji) => (
          <li key={emoji.id} className="flex items-center gap-3 rounded-md border border-border px-3 py-2">
            <img src={`/api/media/${emoji.mediaId}`} alt="" className="h-5 w-5" />
            <span className="min-w-0 flex-1 font-mono text-xs">:{emoji.shortcode}:</span>
            <Button type="button" variant="ghost" onClick={() => setRemoveId(emoji.id)}>Delete</Button>
          </li>
        ))}
      </ul>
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
    </div>
  );
}