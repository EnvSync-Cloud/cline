"use client";

import { deleteFolderAction } from "@/lib/actions";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

const NOT_EMPTY = "Folder is not empty.";

export function DeleteFolderDialog({
  folder,
  open,
  onOpenChange,
}: {
  folder: { id: string; name: string; pages: number; subfolders: number } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsForce, setNeedsForce] = useState(false);
  const pages = folder?.pages ?? 0;
  const subfolders = folder?.subfolders ?? 0;
  const nonempty = needsForce || pages > 0 || subfolders > 0;

  function close(next: boolean) {
    if (!next) {
      setError(null);
      setNeedsForce(false);
    }
    onOpenChange(next);
  }

  function remove(force: boolean) {
    if (!folder) return;
    setPending(true);
    setError(null);
    void deleteFolderAction(folder.id, force)
      .then((removed) => {
        close(false);
        toast("Folder deleted", removed.name);
        router.push("/docs");
        router.refresh();
      })
      .catch((cause: unknown) => {
        const message = cause instanceof Error ? cause.message : "Could not delete the folder.";
        if (!force && message.startsWith(NOT_EMPTY)) {
          setNeedsForce(true);
          setError("This folder still has pages or subfolders that are not shown in the sidebar.");
          return;
        }
        setError(message);
      })
      .finally(() => setPending(false));
  }

  const detail = nonempty
    ? `“${folder?.name || "Folder"}” contains ${pages} ${pages === 1 ? "page" : "pages"} and ${subfolders} ${subfolders === 1 ? "subfolder" : "subfolders"}. Deleting it keeps the pages and removes them from the folder. Subfolders are deleted.`
    : `Delete “${folder?.name || "Folder"}”? This cannot be undone.`;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{nonempty ? "Delete folder and unfile pages?" : "Delete folder?"}</DialogTitle>
          <DialogDescription>{detail}</DialogDescription>
        </DialogHeader>
        {error ? <p className="text-[13px] text-red-300">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" disabled={pending || !folder} onClick={() => remove(nonempty)}>
            {nonempty ? "Delete and unfile" : "Delete"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
