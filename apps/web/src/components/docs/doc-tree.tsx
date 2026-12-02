"use client";

import type { DocRecord, FolderRecord } from "@cline/db";
import { Button } from "@cline/ui";
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createDocAction, createFolderAction, reorderDocAction, reorderFolderAction, updateDocIconAction, updateFolderIconAction } from "@/lib/actions";
import { EmojiPicker, folderIcon, pageIcon } from "./emoji-picker";

function RowBody({ href, label, icon, onIcon, drag }: { href: string; label: string; icon: string; onIcon: (icon: string) => void; drag?: ButtonHTMLAttributes<HTMLButtonElement> }) {
  const pathname = usePathname();
  const active = pathname === href;
  return (
    <div className={`flex items-center gap-1.5 rounded-md px-1 ${active ? "bg-accent" : "hover:bg-accent/60"}`}>
      <button type="button" className="cursor-grab text-[10px] text-muted-foreground opacity-0 hover:opacity-100" aria-label={`Reorder ${label}`} {...drag}>
        ⋮⋮
      </button>
      <EmojiPicker value={icon} label={label} onChange={onIcon} />
      <Link href={href} className="min-w-0 flex-1 truncate py-1 text-[13px] text-foreground">
        {label}
      </Link>
    </div>
  );
}

function SortableRow(props: { id: string; href: string; label: string; icon: string; onIcon: (icon: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={isDragging ? "opacity-60" : undefined}>
      <RowBody {...props} drag={{ ...attributes, ...listeners }} />
    </div>
  );
}

function SortableList<T extends { id: string }>({ items, onReorder, render }: { items: T[]; onReorder: (id: string, beforeId: string | null, afterId: string | null) => void; render: (item: T, sortable: boolean) => ReactNode }) {
  const [ready, setReady] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  useEffect(() => setReady(true), []);
  if (!ready) {
    return <div className="flex flex-col gap-1">{items.map((item) => <div key={item.id}>{render(item, false)}</div>)}</div>;
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={(event: DragEndEvent) => {
        const { active, over } = event;
        if (!over || active.id === over.id) return;
        const ids = items.map((item) => item.id);
        const from = ids.indexOf(String(active.id));
        const to = ids.indexOf(String(over.id));
        if (from < 0 || to < 0) return;
        const next = arrayMove(items, from, to);
        const index = next.findIndex((item) => item.id === active.id);
        onReorder(String(active.id), next[index - 1]?.id ?? null, next[index + 1]?.id ?? null);
      }}
    >
      <SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-1">{items.map((item) => <div key={item.id}>{render(item, true)}</div>)}</div>
      </SortableContext>
    </DndContext>
  );
}

export function DocTree({ docs, folders }: { docs: DocRecord[]; folders: FolderRecord[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function addDoc(folderId: string | null, parentId: string | null) {
    setPending(true);
    try {
      const doc = await createDocAction("Untitled", folderId, parentId);
      router.push(`/docs/${doc.id}`);
    } finally {
      setPending(false);
    }
  }

  async function addFolder(parentId: string | null) {
    const name = window.prompt("Folder name");
    if (!name) return;
    setPending(true);
    try {
      await createFolderAction(name, parentId);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  function renderFolders(parentId: string | null, depth: number): ReactNode {
    const branch = folders.filter((folder) => folder.parentId === parentId);
    if (branch.length === 0 && parentId !== null) return null;
    return (
      <SortableList
        items={branch}
        onReorder={(id, beforeId, afterId) => {
          void reorderFolderAction(id, beforeId, afterId).then(() => router.refresh());
        }}
        render={(folder, sortable) => (
          <div className="py-1" style={{ paddingLeft: depth * 12 }}>
            {sortable ? (
              <SortableRow
                id={folder.id}
                href={`/docs?folder=${folder.id}`}
                label={folder.name}
                icon={folderIcon(folder.icon)}
                onIcon={(icon) => void updateFolderIconAction(folder.id, icon).then(() => router.refresh())}
              />
            ) : (
              <RowBody
                href={`/docs?folder=${folder.id}`}
                label={folder.name}
                icon={folderIcon(folder.icon)}
                onIcon={(icon) => void updateFolderIconAction(folder.id, icon).then(() => router.refresh())}
              />
            )}
            <div className="mt-1 flex gap-2 pl-6">
              <button type="button" className="text-[11px] text-muted-foreground hover:text-foreground" onClick={() => void addDoc(folder.id, null)}>
                New page
              </button>
              <button type="button" className="text-[11px] text-muted-foreground hover:text-foreground" onClick={() => void addFolder(folder.id)}>
                New folder
              </button>
            </div>
            {renderFolders(folder.id, depth + 1)}
            {renderDocs(folder.id, null, depth + 1)}
          </div>
        )}
      />
    );
  }

  function renderDocs(folderId: string | null, parentId: string | null, depth: number): ReactNode {
    const branch = docs.filter((doc) => doc.folderId === folderId && doc.parentId === parentId);
    if (branch.length === 0) return null;
    return (
      <SortableList
        items={branch}
        onReorder={(id, beforeId, afterId) => {
          void reorderDocAction(id, beforeId, afterId).then(() => router.refresh());
        }}
        render={(doc, sortable) => (
          <div className="py-1" style={{ paddingLeft: depth * 12 }}>
            {sortable ? (
              <SortableRow
                id={doc.id}
                href={`/docs/${doc.id}`}
                label={doc.title}
                icon={pageIcon(doc.icon)}
                onIcon={(icon) => void updateDocIconAction(doc.id, icon).then(() => router.refresh())}
              />
            ) : (
              <RowBody
                href={`/docs/${doc.id}`}
                label={doc.title}
                icon={pageIcon(doc.icon)}
                onIcon={(icon) => void updateDocIconAction(doc.id, icon).then(() => router.refresh())}
              />
            )}
            <button type="button" className="ml-6 text-[11px] text-muted-foreground hover:text-foreground" onClick={() => void addDoc(doc.folderId, doc.id)}>
              New subpage
            </button>
            {renderDocs(doc.folderId, doc.id, depth + 1)}
          </div>
        )}
      />
    );
  }

  return (
    <div>
      <div className="mb-3 flex items-center justify-between px-1">
        <p className="text-xs font-medium text-muted-foreground">Pages</p>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => void addDoc(null, null)}>
            + Page
          </Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => void addFolder(null)}>
            + Folder
          </Button>
        </div>
      </div>
      {renderFolders(null, 0)}
      <div className="mt-4">{renderDocs(null, null, 0)}</div>
    </div>
  );
}
