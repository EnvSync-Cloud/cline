"use client";

import { deleteDocAction } from "@/lib/actions";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function DeleteDocDialog({
  doc,
  open,
  onOpenChange,
}: {
  doc: { id: string; title: string; folderId: string | null } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Delete “{doc?.title || "Untitled"}”?</DialogTitle>
          <DialogDescription>This cannot be undone. Child documents have to be moved or deleted first.</DialogDescription>
        </DialogHeader>
        {error ? <p className="text-[13px] text-red-300">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={pending || !doc}
            onClick={() => {
              if (!doc) return;
              setPending(true);
              setError(null);
              void deleteDocAction(doc.id)
                .then((removed) => {
                  onOpenChange(false);
                  toast("Deleted", removed.title);
                  router.push(removed.folderId ? `/docs?folder=${removed.folderId}` : "/docs");
                  router.refresh();
                })
                .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not delete."))
                .finally(() => setPending(false));
            }}
          >
            Delete
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
