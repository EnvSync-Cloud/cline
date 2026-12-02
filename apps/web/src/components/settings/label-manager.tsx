"use client";

import { archiveLabelAction, createLabelRecordAction, deleteLabelAction, mergeLabelsAction, updateLabelAction } from "@/lib/actions";
import type { LabelRecord } from "@cline/db";
import { Button, Chip, Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea, TreeList, type TreeNode } from "@cline/ui";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

export function LabelManager({ labels, scope = "issue" }: { labels: LabelRecord[]; scope?: "issue" | "project" }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState("#5e6ad2");
  const [parentId, setParentId] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [mergeSource, setMergeSource] = useState("");
  const [mergeTarget, setMergeTarget] = useState("");
  const [error, setError] = useState<string | null>(null);
  const tree = useMemo(() => labelTree(labels.filter((label) => !label.archivedAt)), [labels]);

  async function run(work: () => Promise<unknown>) {
    try {
      await work();
      setError(null);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the label");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <form
        className="grid gap-2 md:grid-cols-[1fr_1fr_8rem_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            if (editing) await updateLabelAction({ id: editing, name, description, color, parentId: parentId || null });
            else await createLabelRecordAction({ name, description, color, parentId: parentId || null, scope });
            setEditing(null);
            setName("");
            setDescription("");
            setParentId("");
          });
        }}
      >
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Name" aria-label="Label name" required />
        <Input value={color} onChange={(event) => setColor(event.target.value)} aria-label="Color" />
        <select value={parentId} onChange={(event) => setParentId(event.target.value)} className="h-8 rounded-md border border-border bg-card px-2 text-xs" aria-label="Group">
          <option value="">No group</option>
          {labels.filter((label) => !label.archivedAt && label.id !== editing).map((label) => (
            <option key={label.id} value={label.id}>
              {label.name}
            </option>
          ))}
        </select>
        <Button type="submit">{editing ? "Save" : "Create"}</Button>
        <Textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Description" aria-label="Description" className="md:col-span-4" />
      </form>
      <TreeList nodes={tree} onSelect={(id) => {
        const label = labels.find((item) => item.id === id);
        if (!label) return;
        setEditing(label.id);
        setName(label.name);
        setDescription(label.description);
        setColor(label.color);
        setParentId(label.parentId ?? "");
      }} />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Label</TableHead>
            <TableHead>Description</TableHead>
            <TableHead>Usage</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {labels.map((label) => (
            <TableRow key={label.id}>
              <TableCell>
                <Chip color={label.color}>{label.name}</Chip>
                {label.archivedAt ? <span className="ml-2 text-[10px] text-muted-foreground">Archived</span> : null}
              </TableCell>
              <TableCell>{label.description}</TableCell>
              <TableCell>{label.usageCount}</TableCell>
              <TableCell className="text-right">
                <button type="button" className="mr-2 text-xs text-muted-foreground hover:text-foreground" onClick={() => void run(() => archiveLabelAction(label.id, !label.archivedAt))}>
                  {label.archivedAt ? "Unarchive" : "Archive"}
                </button>
                <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => void run(() => deleteLabelAction(label.id))}>
                  Delete
                </button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => mergeLabelsAction(mergeSource, mergeTarget));
        }}
      >
        <select value={mergeSource} onChange={(event) => setMergeSource(event.target.value)} className="h-8 rounded-md border border-border bg-card px-2 text-xs" aria-label="Merge from">
          <option value="">Merge from</option>
          {labels.map((label) => (
            <option key={label.id} value={label.id}>
              {label.name}
            </option>
          ))}
        </select>
        <select value={mergeTarget} onChange={(event) => setMergeTarget(event.target.value)} className="h-8 rounded-md border border-border bg-card px-2 text-xs" aria-label="Merge into">
          <option value="">Into</option>
          {labels.map((label) => (
            <option key={label.id} value={label.id}>
              {label.name}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline" disabled={!mergeSource || !mergeTarget}>
          Merge
        </Button>
      </form>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}

function labelTree(labels: LabelRecord[]): TreeNode[] {
  const byParent = new Map<string | null, LabelRecord[]>();
  for (const label of labels) {
    const key = label.parentId && labels.some((item) => item.id === label.parentId) ? label.parentId : null;
    const list = byParent.get(key) ?? [];
    list.push(label);
    byParent.set(key, list);
  }
  const walk = (parentId: string | null): TreeNode[] =>
    (byParent.get(parentId) ?? []).map((label) => ({ id: label.id, label: label.name, hint: String(label.usageCount), children: walk(label.id) }));
  return walk(null);
}
