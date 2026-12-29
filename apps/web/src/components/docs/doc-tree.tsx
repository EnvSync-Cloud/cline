"use client";

import type { DocRecord, FolderRecord } from "@cline/db";
import { parseDocSort, planRankUpdates, reorderIds, sortTreeItems, type DocSortMode } from "@cline/helpers/doc-order";
import {
  Button,
  cn,
  Emoji,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@cline/ui";
import {
  closestCenter,
  DndContext,
  PointerSensor,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DraggableAttributes,
  type DraggableSyntheticListeners,
} from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowUpDown, ChevronRight, FileText, Folder, FolderOpen, GripVertical, MoreHorizontal, Plus, Search } from "lucide-react";
import { DeleteDocDialog } from "./doc-delete-dialog";
import { DeleteFolderDialog } from "./folder-delete-dialog";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  createDocAction,
  createFolderAction,
  createMeetingNoteAction,
  moveDocAction,
  moveFolderAction,
  reorderDocsAction,
  reorderFoldersAction,
  renameFolderAction,
  updateDocIconAction,
  updateDocTitleAction,
  updateFolderIconAction,
} from "@/lib/actions";
import { usePreferences } from "@/components/providers/preferences-provider";
import { EmojiPicker } from "./emoji-picker";

const SORT_LABELS: { id: DocSortMode; label: string }[] = [
  { id: "manual", label: "Manual" },
  { id: "title-asc", label: "Title A–Z" },
  { id: "title-desc", label: "Title Z–A" },
  { id: "updated", label: "Recently updated" },
];

const ROOT_ID = "root";

type DragKind = "doc" | "folder" | "into" | "root";
type DragHandle = { attributes: DraggableAttributes; listeners: DraggableSyntheticListeners };
type Draft =
  | { kind: "rename-doc"; id: string }
  | { kind: "rename-folder"; id: string }
  | { kind: "create-doc"; folderId: string | null; parentId: string | null }
  | { kind: "create-folder"; parentId: string | null };

function dragId(kind: "doc" | "folder", id: string) {
  return `${kind}:${id}`;
}

function intoId(id: string) {
  return `into:${id}`;
}

function pageWellId(id: string) {
  return `into:page:${id}`;
}

function parseDrag(value: string): { kind: DragKind; id: string } | null {
  if (value === ROOT_ID) return { kind: "root", id: "" };
  const split = value.indexOf(":");
  if (split <= 0) return null;
  const kind = value.slice(0, split);
  const id = value.slice(split + 1);
  if (!id) return null;
  if (kind === "doc" || kind === "folder" || kind === "into") return { kind, id };
  return null;
}

function docSiblings(list: DocRecord[], folderId: string | null, parentId: string | null, mode: DocSortMode = "manual") {
  return sortTreeItems(
    list.filter((doc) => (doc.folderId ?? null) === folderId && (doc.parentId ?? null) === parentId),
    mode,
  );
}

function folderSiblings(list: FolderRecord[], parentId: string | null, mode: DocSortMode = "manual") {
  return sortTreeItems(
    list.filter((folder) => (folder.parentId ?? null) === parentId).map((folder) => ({ ...folder, title: folder.name })),
    mode,
  );
}

function dropPlace(event: DragEndEvent): "before" | "after" {
  const overRect = event.over?.rect;
  const translated = event.active.rect.current.translated;
  if (!overRect || !translated) return "after";
  const activeMid = translated.top + translated.height / 2;
  const overMid = overRect.top + overRect.height / 2;
  return activeMid <= overMid ? "before" : "after";
}

function docContains(docs: DocRecord[], ancestorId: string, nodeId: string) {
  let cursor: string | null = nodeId;
  const seen = new Set<string>();
  while (cursor) {
    if (cursor === ancestorId) return true;
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    cursor = docs.find((doc) => doc.id === cursor)?.parentId ?? null;
  }
  return false;
}

function folderContains(folders: FolderRecord[], ancestorId: string, nodeId: string) {
  let cursor: string | null = nodeId;
  const seen = new Set<string>();
  while (cursor) {
    if (cursor === ancestorId) return true;
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    cursor = folders.find((folder) => folder.id === cursor)?.parentId ?? null;
  }
  return false;
}

function withDocMove(list: DocRecord[], id: string, folderId: string | null, parentId: string | null, rank: string) {
  const current = list.find((doc) => doc.id === id);
  if (!current) return list;
  const descendants = new Set<string>();
  if ((current.folderId ?? null) !== folderId) {
    const children = new Map<string, string[]>();
    for (const doc of list) {
      if (!doc.parentId) continue;
      const bucket = children.get(doc.parentId) ?? [];
      bucket.push(doc.id);
      children.set(doc.parentId, bucket);
    }
    const pending = [...(children.get(id) ?? [])];
    while (pending.length > 0) {
      const childId = pending.pop();
      if (!childId || descendants.has(childId)) continue;
      descendants.add(childId);
      pending.push(...(children.get(childId) ?? []));
    }
  }
  return list.map((doc) => {
    if (doc.id === id) return { ...doc, folderId, parentId, rank };
    if (descendants.has(doc.id)) return { ...doc, folderId };
    return doc;
  });
}

const treeCollision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  if (hits.length === 0) return closestCenter(args);
  return hits.slice().sort((left, right) => {
    if (left.id === ROOT_ID) return 1;
    if (right.id === ROOT_ID) return -1;
    const area = (id: typeof left.id) => {
      const rect = args.droppableRects.get(id);
      return rect ? rect.width * rect.height : Number.POSITIVE_INFINITY;
    };
    return area(left.id) - area(right.id);
  });
};

function NameField({ initial, placeholder, onSubmit, onCancel }: { initial: string; placeholder: string; onSubmit: (value: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial);
  const mode = useRef<"idle" | "done">("idle");
  const field = useRef<HTMLInputElement>(null);

  function finish(next: string | null) {
    if (mode.current !== "idle") return;
    mode.current = "done";
    if (next) onSubmit(next);
    else onCancel();
  }

  // The actions menu restores focus to its trigger after close, which beats `autoFocus`
  // and leaves the field open but unfocused. Keys then land in whatever still had focus.
  useEffect(() => {
    const id = window.setTimeout(() => field.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <input
      ref={field}
      value={value}
      placeholder={placeholder}
      aria-label={placeholder}
      onPointerDown={(event) => event.stopPropagation()}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") {
          event.preventDefault();
          finish(value.trim() || null);
        } else if (event.key === "Escape") {
          event.preventDefault();
          finish(null);
        }
      }}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Element && next.closest("[role='menu'], [aria-label^='Actions for']")) return;
        finish(null);
      }}
      className="h-6 min-w-0 flex-1 rounded border border-border bg-background px-1.5 text-[13px] text-foreground outline-none focus:ring-1 focus:ring-ring"
    />
  );
}

function TypeGlyph({ kind, icon, open }: { kind: "doc" | "folder"; icon: string | null; open: boolean }) {
  if (icon) return <Emoji value={icon} className="text-sm leading-none" />;
  if (kind === "folder") return open ? <FolderOpen className="h-3.5 w-3.5" /> : <Folder className="h-3.5 w-3.5" />;
  return <FileText className="h-3.5 w-3.5" />;
}

function SortableRow({ id, children }: { id: string; children: (handle: DragHandle) => ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={isDragging ? "relative z-10 opacity-60" : undefined}>
      {children({ attributes, listeners })}
    </div>
  );
}

function MaybeSortable({ id, enabled, children }: { id: string; enabled: boolean; children: (handle?: DragHandle) => ReactNode }) {
  if (!enabled) return children();
  return <SortableRow id={id}>{children}</SortableRow>;
}

function DropWell({ id, empty, children }: { id: string; empty: boolean; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={cn("ml-2.5 border-l border-border/70 pl-1", empty && "min-h-6", isOver && "rounded-sm bg-accent/30")}>
      {children}
    </div>
  );
}

function Indent({ enabled, dropId, empty, children }: { enabled: boolean; dropId: string; empty: boolean; children: ReactNode }) {
  if (!enabled) return <div className="ml-2.5 border-l border-border/70 pl-1">{children}</div>;
  return (
    <DropWell id={dropId} empty={empty}>
      {children}
    </DropWell>
  );
}

function RootWell({ children }: { children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: ROOT_ID });
  return (
    <div ref={setNodeRef} className={cn("min-h-8 rounded-md", isOver && "bg-accent/20")}>
      {children}
    </div>
  );
}

function TreeRow({
  kind,
  label,
  href,
  active,
  icon,
  open,
  canExpand,
  handle,
  renaming,
  menuOpen,
  createLabel,
  showFolderAction,
  onToggle,
  onNavigate,
  onIcon,
  onRename,
  onRenameCancel,
  onCreate,
  onCreateFolder,
  onRenameStart,
  onMenu,
  onDelete,
}: {
  kind: "doc" | "folder";
  label: string;
  href: string;
  active: boolean;
  icon: string | null;
  open: boolean;
  canExpand: boolean;
  handle?: DragHandle;
  renaming: boolean;
  menuOpen: boolean;
  createLabel: string;
  showFolderAction: boolean;
  onToggle: () => void;
  onNavigate: () => void;
  onIcon: (icon: string) => void;
  onRename: (value: string) => void;
  onRenameCancel: () => void;
  onCreate: () => void;
  onCreateFolder?: () => void;
  onRenameStart: () => void;
  onMenu: (open: boolean) => void;
  onDelete?: () => void;
}) {
  const holdFocus = useRef(false);
  return (
    <div className={cn("group flex h-7 items-center gap-0.5 rounded-md px-1", active ? "bg-accent text-accent-foreground" : "hover:bg-accent/60")}>
      <span
        aria-label={`Reorder ${label}`}
        className={cn("flex h-5 w-4 shrink-0 items-center justify-center text-muted-foreground", handle ? "cursor-grab opacity-0 group-hover:opacity-100" : "invisible")}
        {...(renaming ? {} : (handle?.attributes ?? {}))}
        {...(renaming ? {} : (handle?.listeners ?? {}))}
      >
        <GripVertical className="h-3 w-3" />
      </span>
      {canExpand ? (
        <button
          type="button"
          aria-label={open ? `Collapse ${label}` : `Expand ${label}`}
          aria-expanded={open}
          onClick={onToggle}
          onPointerDown={(event) => event.stopPropagation()}
          className="flex h-5 w-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
        >
          <ChevronRight className={cn("h-3 w-3 transition-transform", open && "rotate-90")} />
        </button>
      ) : (
        <span className="h-5 w-4 shrink-0" />
      )}
      <span onPointerDown={(event) => event.stopPropagation()}>
        <EmojiPicker value={icon ?? ""} label={label} onChange={onIcon}>
          <TypeGlyph kind={kind} icon={icon} open={open} />
        </EmojiPicker>
      </span>
      {renaming ? (
        <NameField initial={label} placeholder={kind === "folder" ? "Folder name" : "Page title"} onSubmit={onRename} onCancel={onRenameCancel} />
      ) : (
        <Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined} className="min-w-0 flex-1 truncate text-[13px] leading-7">
          {label}
        </Link>
      )}
      <div className={cn("ml-auto flex items-center", menuOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100")} onPointerDown={(event) => event.stopPropagation()}>
        <button type="button" aria-label={createLabel} onClick={onCreate} className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground">
          <Plus className="h-3 w-3" />
        </button>
        <DropdownMenu open={menuOpen} onOpenChange={onMenu}>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label={`Actions for ${label}`} className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground">
              <MoreHorizontal className="h-3 w-3" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            onCloseAutoFocus={(event) => {
              if (!holdFocus.current) return;
              holdFocus.current = false;
              // Radix otherwise focuses the trigger again and the rename field never receives the caret.
              event.preventDefault();
            }}
          >
            <DropdownMenuItem
              onSelect={() => {
                holdFocus.current = true;
                onRenameStart();
              }}
            >
              Rename
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                holdFocus.current = true;
                onCreate();
              }}
            >
              {createLabel}
            </DropdownMenuItem>
            {showFolderAction && onCreateFolder ? (
              <DropdownMenuItem
                onSelect={() => {
                  holdFocus.current = true;
                  onCreateFolder();
                }}
              >
                New folder
              </DropdownMenuItem>
            ) : null}
            {onDelete ? (
              <DropdownMenuItem
                className="text-red-300 focus:text-red-200"
                onSelect={() => {
                  holdFocus.current = false;
                  onDelete();
                }}
              >
                Delete
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

export function NewDocButton({ folderId = null }: { folderId?: string | null }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <Button
      size="sm"
      disabled={pending}
      onClick={() => {
        setPending(true);
        void createDocAction("Untitled", folderId, null)
          .then((doc) => router.push(`/docs/${doc.id}`))
          .finally(() => setPending(false));
      }}
    >
      <Plus className="h-3.5 w-3.5" />
      New page
    </Button>
  );
}

export function DocTree({
  docs: initialDocs,
  folders: initialFolders,
  userId,
  isAdmin = false,
}: {
  docs: DocRecord[];
  folders: FolderRecord[];
  userId?: string;
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [docs, setDocs] = useState(initialDocs);
  const [folders, setFolders] = useState(initialFolders);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [fieldNonce, setFieldNonce] = useState(0);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [menuId, setMenuId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; title: string; folderId: string | null } | null>(null);
  const [pendingFolder, setPendingFolder] = useState<{ id: string; name: string; pages: number; subfolders: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { preferences, updatePreferences } = usePreferences();
  const sortMode = parseDocSort(preferences.uiState.docTreeSort);
  const [ready, setReady] = useState(false);
  const busy = useRef(false);
  const holdCreate = useRef(false);
  const hoverTimer = useRef(0);
  const docsRef = useRef(docs);
  const foldersRef = useRef(folders);
  docsRef.current = docs;
  foldersRef.current = folders;
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const needle = query.trim().toLowerCase();
  const dragging = ready && needle.length === 0 && sortMode === "manual";
  const folderQuery = searchParams.get("folder");
  const activeFolder = pathname === "/docs" ? folderQuery : null;
  const activeDoc = pathname.startsWith("/docs/") ? (pathname.slice("/docs/".length).split("/")[0] ?? "") : null;

  useEffect(() => setReady(true), []);
  useEffect(() => {
    setDocs(initialDocs);
    setFolders(initialFolders);
  }, [initialDocs, initialFolders]);

  useEffect(() => {
    const folderParam = pathname === "/docs" ? folderQuery : null;
    const docParam = pathname.startsWith("/docs/") ? (pathname.slice("/docs/".length).split("/")[0] ?? "") : "";
    setCollapsed((current) => {
      const next = new Set(current);
      const openFolderChain = (id: string | null) => {
        let cursor = id;
        const seen = new Set<string>();
        while (cursor && !seen.has(cursor)) {
          seen.add(cursor);
          next.delete(`folder:${cursor}`);
          cursor = foldersRef.current.find((folder) => folder.id === cursor)?.parentId ?? null;
        }
      };
      if (folderParam) openFolderChain(folderParam);
      if (docParam) {
        const doc = docsRef.current.find((item) => item.id === docParam);
        if (!doc) return next;
        openFolderChain(doc.folderId);
        let parent = doc.parentId;
        const seen = new Set<string>();
        while (parent && !seen.has(parent)) {
          seen.add(parent);
          next.delete(`doc:${parent}`);
          parent = docsRef.current.find((item) => item.id === parent)?.parentId ?? null;
        }
      }
      return next;
    });
  }, [pathname, folderQuery]);

  const visible = useMemo(() => {
    if (!needle) return { folders: new Set(folders.map((folder) => folder.id)), docs: new Set(docs.map((doc) => doc.id)) };
    const folderIds = new Set<string>();
    const docIds = new Set<string>();
    const addFolderChain = (id: string | null) => {
      let cursor = id;
      const seen = new Set<string>();
      while (cursor && !seen.has(cursor)) {
        seen.add(cursor);
        folderIds.add(cursor);
        cursor = folders.find((folder) => folder.id === cursor)?.parentId ?? null;
      }
    };
    for (const folder of folders) {
      if (folder.name.toLowerCase().includes(needle)) addFolderChain(folder.id);
    }
    for (const doc of docs) {
      if (!doc.title.toLowerCase().includes(needle)) continue;
      let cursor: string | null = doc.id;
      const seen = new Set<string>();
      while (cursor && !seen.has(cursor)) {
        seen.add(cursor);
        docIds.add(cursor);
        cursor = docs.find((item) => item.id === cursor)?.parentId ?? null;
      }
      addFolderChain(doc.folderId);
    }
    return { folders: folderIds, docs: docIds };
  }, [docs, folders, needle]);

  function isOpen(key: string) {
    return needle.length > 0 || !collapsed.has(key);
  }

  function toggle(key: string) {
    if (needle) return;
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function expand(key: string) {
    setCollapsed((current) => {
      if (!current.has(key)) return current;
      const next = new Set(current);
      next.delete(key);
      return next;
    });
  }

  function fail(cause: unknown) {
    setError(cause instanceof Error ? cause.message : "Something went wrong");
    setFieldNonce((current) => current + 1);
  }

  async function commitCreateDoc(title: string, folderId: string | null, parentId: string | null) {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      const doc = await createDocAction(title, folderId, parentId);
      setDraft(null);
      router.push(`/docs/${doc.id}`);
    } catch (cause) {
      fail(cause);
    } finally {
      busy.current = false;
    }
  }

  async function commitCreateFolder(name: string, parentId: string | null) {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      await createFolderAction(name, parentId);
      setDraft(null);
      router.refresh();
    } catch (cause) {
      fail(cause);
    } finally {
      busy.current = false;
    }
  }

  async function commitRenameDoc(id: string, title: string) {
    const current = docs.find((doc) => doc.id === id);
    if (!current || current.title === title) {
      setDraft(null);
      return;
    }
    if (busy.current) return;
    busy.current = true;
    setError(null);
    const previous = docs;
    setDocs(docs.map((doc) => (doc.id === id ? { ...doc, title } : doc)));
    setDraft(null);
    try {
      await updateDocTitleAction(id, title);
      router.refresh();
    } catch (cause) {
      setDocs(previous);
      setDraft({ kind: "rename-doc", id });
      fail(cause);
    } finally {
      busy.current = false;
    }
  }

  async function commitRenameFolder(id: string, name: string) {
    const current = folders.find((folder) => folder.id === id);
    if (!current || current.name === name) {
      setDraft(null);
      return;
    }
    if (busy.current) return;
    busy.current = true;
    setError(null);
    const previous = folders;
    setFolders(folders.map((folder) => (folder.id === id ? { ...folder, name } : folder)));
    setDraft(null);
    try {
      await renameFolderAction(id, name);
      router.refresh();
    } catch (cause) {
      setFolders(previous);
      setDraft({ kind: "rename-folder", id });
      fail(cause);
    } finally {
      busy.current = false;
    }
  }

  function startCreateDoc(folderId: string | null, parentId: string | null) {
    if (folderId) expand(`folder:${folderId}`);
    if (parentId) expand(`doc:${parentId}`);
    setMenuId(null);
    setDraft({ kind: "create-doc", folderId, parentId });
  }

  function startCreateFolder(parentId: string | null) {
    if (parentId) expand(`folder:${parentId}`);
    setMenuId(null);
    setDraft({ kind: "create-folder", parentId });
  }

  function onDragOver(event: DragOverEvent) {
    window.clearTimeout(hoverTimer.current);
    const target = parseDrag(String(event.over?.id ?? ""));
    if (!target) return;
    const key = target.kind === "folder" ? `folder:${target.id}` : target.kind === "into" && target.id.startsWith("page:") ? `doc:${target.id.slice("page:".length)}` : target.kind === "into" ? `folder:${target.id}` : null;
    if (!key) return;
    hoverTimer.current = window.setTimeout(() => {
      setCollapsed((current) => {
        if (!current.has(key)) return current;
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }, 320);
  }

  async function onDragEnd(event: DragEndEvent) {
    window.clearTimeout(hoverTimer.current);
    const { active, over } = event;
    if (!over || active.id === over.id || busy.current) return;
    const from = parseDrag(String(active.id));
    const target = parseDrag(String(over.id));
    if (!from || !target || from.kind === "into" || from.kind === "root") return;

    if (from.kind === "doc") {
      const doc = docs.find((item) => item.id === from.id);
      if (!doc || (target.kind === "doc" && target.id === doc.id)) return;
      let folderId = doc.folderId;
      let parentId = doc.parentId;
      let ordered: string[] | null = null;
      if (target.kind === "root") {
        folderId = null;
        parentId = null;
        ordered = [...docSiblings(docs, null, null).map((item) => item.id).filter((id) => id !== doc.id), doc.id];
      } else if (target.kind === "into" && target.id.startsWith("page:")) {
        const pageId = target.id.slice("page:".length);
        const parent = docs.find((item) => item.id === pageId);
        if (!parent || parent.id === doc.id || docContains(docs, doc.id, parent.id)) return;
        folderId = parent.folderId;
        parentId = parent.id;
        ordered = [...docSiblings(docs, parent.folderId, parent.id).map((item) => item.id).filter((id) => id !== doc.id), doc.id];
      } else if (target.kind === "folder" || target.kind === "into") {
        if (!folders.some((folder) => folder.id === target.id)) return;
        folderId = target.id;
        parentId = null;
        ordered = [...docSiblings(docs, target.id, null).map((item) => item.id).filter((id) => id !== doc.id), doc.id];
      } else {
        const overDoc = docs.find((item) => item.id === target.id);
        if (!overDoc) return;
        folderId = overDoc.folderId;
        parentId = overDoc.parentId;
        const siblingIds = docSiblings(docs, overDoc.folderId, overDoc.parentId).map((item) => item.id);
        const base = siblingIds.includes(doc.id) ? siblingIds : [...siblingIds, doc.id];
        ordered = reorderIds(base, doc.id, overDoc.id, dropPlace(event));
      }
      if (!ordered) return;
      const sameParent = (doc.folderId ?? null) === folderId && (doc.parentId ?? null) === parentId;
      const currentIds = docSiblings(docs, folderId, parentId).map((item) => item.id);
      if (sameParent && currentIds.join("\0") === ordered.join("\0")) return;
      const updates = planRankUpdates(ordered, new Map(docs.map((item) => [item.id, item.rank])));
      const rank = updates.find((item) => item.id === doc.id)?.rank ?? doc.rank;
      const moved = withDocMove(docs, doc.id, folderId, parentId, rank);
      const rankById = new Map(updates.map((item) => [item.id, item.rank]));
      const next = moved.map((item) => (rankById.has(item.id) ? { ...item, rank: rankById.get(item.id) ?? item.rank } : item));
      const previous = docs;
      setDocs(next);
      if (folderId) expand(`folder:${folderId}`);
      if (parentId) expand(`doc:${parentId}`);
      busy.current = true;
      setError(null);
      try {
        if (!sameParent) await moveDocAction({ id: doc.id, folderId, parentId, rank });
        if (updates.length > 0) await reorderDocsAction(doc.id, updates);
        router.refresh();
      } catch (cause) {
        setDocs(previous);
        fail(cause);
      } finally {
        busy.current = false;
      }
      return;
    }

    const folder = folders.find((item) => item.id === from.id);
    if (!folder) return;
    // Dropping a folder on a folder adopts that folder's parent. It does not nest under the target.
    if (target.kind === "doc" || target.kind === "into") return;
    let parentId = folder.parentId;
    let ordered: string[] | null = null;
    if (target.kind === "root") {
      parentId = null;
      ordered = [...folderSiblings(folders, null).map((item) => item.id).filter((id) => id !== folder.id), folder.id];
    } else {
      const overFolder = folders.find((item) => item.id === target.id);
      if (!overFolder || overFolder.id === folder.id) return;
      if (folderContains(folders, folder.id, overFolder.id)) return;
      parentId = overFolder.parentId;
      if (parentId === folder.id) return;
      const siblingIds = folderSiblings(folders, parentId).map((item) => item.id);
      const base = siblingIds.includes(folder.id) ? siblingIds : [...siblingIds, folder.id];
      ordered = reorderIds(base, folder.id, overFolder.id, dropPlace(event));
    }
    if (!ordered) return;
    const sameParent = (folder.parentId ?? null) === parentId;
    const currentIds = folderSiblings(folders, parentId).map((item) => item.id);
    if (sameParent && currentIds.join("\0") === ordered.join("\0")) return;
    const updates = planRankUpdates(ordered, new Map(folders.map((item) => [item.id, item.rank])));
    const rank = updates.find((item) => item.id === folder.id)?.rank ?? folder.rank;
    const rankById = new Map(updates.map((item) => [item.id, item.rank]));
    const next = folders.map((item) => {
      if (item.id === folder.id) return { ...item, parentId, rank: rankById.get(item.id) ?? rank };
      return rankById.has(item.id) ? { ...item, rank: rankById.get(item.id) ?? item.rank } : item;
    });
    const previous = folders;
    setFolders(next);
    if (parentId) expand(`folder:${parentId}`);
    busy.current = true;
    setError(null);
    try {
      if (!sameParent) await moveFolderAction({ id: folder.id, parentId, rank });
      if (updates.length > 0) await reorderFoldersAction(updates);
      router.refresh();
    } catch (cause) {
      setFolders(previous);
      fail(cause);
    } finally {
      busy.current = false;
    }
  }

  function renderCreateDoc(folderId: string | null, parentId: string | null) {
    if (!draft || draft.kind !== "create-doc" || (draft.folderId ?? null) !== folderId || (draft.parentId ?? null) !== parentId) return null;
    return (
      <div key={`create-doc-${fieldNonce}`} className="flex items-center gap-0.5 px-1 py-0.5">
        <span className="w-4" />
        <span className="w-4" />
        <FileText className="h-3.5 w-3.5 text-muted-foreground" />
        <NameField
          initial=""
          placeholder="Page title"
          onSubmit={(title) => void commitCreateDoc(title, folderId, parentId)}
          onCancel={() => setDraft(null)}
        />
      </div>
    );
  }

  function renderCreateFolder(parentId: string | null) {
    if (!draft || draft.kind !== "create-folder" || (draft.parentId ?? null) !== parentId) return null;
    return (
      <div key={`create-folder-${fieldNonce}`} className="flex items-center gap-0.5 px-1 py-0.5">
        <span className="w-4" />
        <span className="w-4" />
        <Folder className="h-3.5 w-3.5 text-muted-foreground" />
        <NameField initial="" placeholder="Folder name" onSubmit={(name) => void commitCreateFolder(name, parentId)} onCancel={() => setDraft(null)} />
      </div>
    );
  }

  function renderDocs(folderId: string | null, parentId: string | null): ReactNode {
    const items = docSiblings(docs, folderId, parentId, sortMode).filter((doc) => visible.docs.has(doc.id));
    const creating = draft?.kind === "create-doc" && (draft.folderId ?? null) === folderId && (draft.parentId ?? null) === parentId;
    if (items.length === 0 && !creating) return null;
    const body = (
      <div className="flex flex-col">
        {items.map((doc) => {
          const childItems = docSiblings(docs, doc.folderId, doc.id, sortMode).filter((item) => visible.docs.has(item.id));
          const open = isOpen(`doc:${doc.id}`);
          const creatingChild = draft?.kind === "create-doc" && draft.parentId === doc.id;
          return (
            <div key={doc.id}>
              <MaybeSortable id={dragId("doc", doc.id)} enabled={dragging}>
                {(handle) => (
                  <TreeRow
                    kind="doc"
                    label={doc.title}
                    href={`/docs/${doc.id}`}
                    active={activeDoc === doc.id}
                    icon={doc.icon}
                    open={open}
                    canExpand={childItems.length > 0 || creatingChild}
                    handle={handle}
                    renaming={draft?.kind === "rename-doc" && draft.id === doc.id}
                    menuOpen={menuId === doc.id}
                    createLabel="New subpage"
                    showFolderAction={false}
                    onToggle={() => toggle(`doc:${doc.id}`)}
                    onNavigate={() => expand(`doc:${doc.id}`)}
                    onIcon={(icon) => {
                      setDocs((current) => current.map((item) => (item.id === doc.id ? { ...item, icon } : item)));
                      void updateDocIconAction(doc.id, icon).then(() => router.refresh());
                    }}
                    onRename={(title) => void commitRenameDoc(doc.id, title)}
                    onRenameCancel={() => setDraft(null)}
                    onCreate={() => startCreateDoc(doc.folderId, doc.id)}
                    onRenameStart={() => {
                      setMenuId(null);
                      setDraft({ kind: "rename-doc", id: doc.id });
                    }}
                    onMenu={(open) => setMenuId(open ? doc.id : null)}
                    onDelete={isAdmin || (userId != null && doc.ownerId === userId) ? () => setPendingDelete({ id: doc.id, title: doc.title, folderId: doc.folderId }) : undefined}
                  />
                )}
              </MaybeSortable>
              {open && (childItems.length > 0 || creatingChild) ? (
                <Indent enabled={dragging} dropId={pageWellId(doc.id)} empty={childItems.length === 0}>
                  {renderDocs(doc.folderId, doc.id)}
                </Indent>
              ) : null}
            </div>
          );
        })}
        {renderCreateDoc(folderId, parentId)}
      </div>
    );
    if (!dragging) return body;
    return (
      <SortableContext items={items.map((doc) => dragId("doc", doc.id))} strategy={verticalListSortingStrategy}>
        {body}
      </SortableContext>
    );
  }

  function renderFolders(parentId: string | null): ReactNode {
    const items = folderSiblings(folders, parentId, sortMode).filter((folder) => visible.folders.has(folder.id));
    const creating = draft?.kind === "create-folder" && (draft.parentId ?? null) === parentId;
    if (items.length === 0 && !creating) return null;
    const body = (
      <div className="flex flex-col">
        {items.map((folder) => {
          const open = isOpen(`folder:${folder.id}`);
          const childFolderCount = folderSiblings(folders, folder.id, sortMode).filter((item) => visible.folders.has(item.id)).length;
          const childDocCount = docSiblings(docs, folder.id, null, sortMode).filter((item) => visible.docs.has(item.id)).length;
          const creatingInside =
            (draft?.kind === "create-folder" && draft.parentId === folder.id) || (draft?.kind === "create-doc" && draft.folderId === folder.id && !draft.parentId);
          return (
            <div key={folder.id}>
              <MaybeSortable id={dragId("folder", folder.id)} enabled={dragging}>
                {(handle) => (
                  <TreeRow
                    kind="folder"
                    label={folder.name}
                    href={`/docs?folder=${folder.id}`}
                    active={activeFolder === folder.id}
                    icon={folder.icon}
                    open={open}
                    canExpand
                    handle={handle}
                    renaming={draft?.kind === "rename-folder" && draft.id === folder.id}
                    menuOpen={menuId === folder.id}
                    createLabel="New page"
                    showFolderAction
                    onToggle={() => toggle(`folder:${folder.id}`)}
                    onNavigate={() => expand(`folder:${folder.id}`)}
                    onIcon={(icon) => {
                      setFolders((current) => current.map((item) => (item.id === folder.id ? { ...item, icon } : item)));
                      void updateFolderIconAction(folder.id, icon).then(() => router.refresh());
                    }}
                    onRename={(name) => void commitRenameFolder(folder.id, name)}
                    onRenameCancel={() => setDraft(null)}
                    onCreate={() => startCreateDoc(folder.id, null)}
                    onCreateFolder={() => startCreateFolder(folder.id)}
                    onRenameStart={() => {
                      setMenuId(null);
                      setDraft({ kind: "rename-folder", id: folder.id });
                    }}
                    onMenu={(open) => setMenuId(open ? folder.id : null)}
                    onDelete={
                      userId
                        ? () =>
                            setPendingFolder({
                              id: folder.id,
                              name: folder.name,
                              pages: docs.filter((doc) => doc.folderId === folder.id).length,
                              subfolders: folders.filter((item) => item.parentId === folder.id).length,
                            })
                        : undefined
                    }
                  />
                )}
              </MaybeSortable>
              {open ? (
                <Indent enabled={dragging} dropId={intoId(folder.id)} empty={childFolderCount + childDocCount === 0 && !creatingInside}>
                  {renderFolders(folder.id)}
                  {renderDocs(folder.id, null)}
                </Indent>
              ) : null}
            </div>
          );
        })}
        {renderCreateFolder(parentId)}
      </div>
    );
    if (!dragging) return body;
    return (
      <SortableContext items={items.map((folder) => dragId("folder", folder.id))} strategy={verticalListSortingStrategy}>
        {body}
      </SortableContext>
    );
  }

  const empty = docs.length === 0 && folders.length === 0;
  const noMatches = !empty && visible.docs.size === 0 && visible.folders.size === 0;
  const tree = (
    <>
      {renderFolders(null)}
      {renderDocs(null, null)}
      {empty && !draft ? <p className="px-2 py-6 text-center text-xs text-muted-foreground">No pages yet. Create one to start writing.</p> : null}
      {noMatches ? <p className="px-2 py-2 text-xs text-muted-foreground">No matches.</p> : null}
    </>
  );

  return (
    <nav aria-label="Documents">
      <div className="mb-2 flex items-center justify-between px-1">
        <Link href="/docs" className={cn("text-[11px] font-medium uppercase tracking-wide", pathname === "/docs" && !activeFolder ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
          Pages
        </Link>
        <div className="flex items-center">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" className="h-6 w-6" aria-label={`Sort pages, ${SORT_LABELS.find((item) => item.id === sortMode)?.label ?? "Manual"}`}>
              <ArrowUpDown className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {SORT_LABELS.map((item) => (
              <DropdownMenuItem key={item.id} onSelect={() => updatePreferences({ uiState: { docTreeSort: item.id } })}>
                <span className={cn("mr-2 inline-block w-3 text-[11px]", sortMode === item.id ? "opacity-100" : "opacity-0")}>✓</span>
                {item.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Create">
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            onCloseAutoFocus={(event) => {
              if (!holdCreate.current) return;
              holdCreate.current = false;
              event.preventDefault();
            }}
          >
            <DropdownMenuItem
              onSelect={() => {
                holdCreate.current = true;
                startCreateDoc(null, null);
              }}
            >
              New page
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                holdCreate.current = true;
                startCreateFolder(null);
              }}
            >
              New folder
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => {
                void createMeetingNoteAction()
                  .then((doc) => router.push(`/docs/${doc.id}`))
                  .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not create the note."));
              }}
            >
              Meeting note
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        </div>
      </div>
      <label className="mb-2 flex items-center gap-1.5 rounded-md border border-border bg-card px-2">
        <Search className="h-3 w-3 shrink-0 text-muted-foreground" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter pages"
          aria-label="Filter pages"
          className="h-7 w-full bg-transparent text-xs outline-none placeholder:text-muted-foreground"
        />
      </label>
      {error ? <p className="mb-2 px-1 text-[11px] text-destructive">{error}</p> : null}
      {dragging ? (
        <DndContext sensors={sensors} collisionDetection={treeCollision} onDragOver={onDragOver} onDragEnd={(event) => void onDragEnd(event)}>
          <RootWell>{tree}</RootWell>
        </DndContext>
      ) : (
        tree
      )}
      <DeleteDocDialog
        doc={pendingDelete}
        open={pendingDelete != null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      />
      <DeleteFolderDialog
        folder={pendingFolder}
        open={pendingFolder != null}
        onOpenChange={(open) => {
          if (!open) setPendingFolder(null);
        }}
      />
    </nav>
  );
}
