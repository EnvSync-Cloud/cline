"use client";

import { deleteProjectStatusAction, saveProjectStatusAction } from "@/lib/actions";
import { PROJECT_STATUS_CATEGORIES, type ProjectStatusCategory } from "@cline/config/constants";
import type { ProjectStatusRecord } from "@cline/db";
import { Button, Input, toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

const field = "h-8 rounded-md border border-border bg-card px-2 text-xs";

export function ProjectStatusManager({ statuses }: { statuses: ProjectStatusRecord[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ProjectStatusCategory>("planned");
  const [color, setColor] = useState("#5e6ad2");
  const [editing, setEditing] = useState<string | null>(null);

  async function run(work: () => Promise<unknown>) {
    try {
      await work();
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await saveProjectStatusAction({ id: editing ?? undefined, name, category, color });
            setEditing(null);
            setName("");
          });
        }}
      >
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Status name" required />
        <select className={field} value={category} onChange={(event) => setCategory(event.target.value as ProjectStatusCategory)}>
          {PROJECT_STATUS_CATEGORIES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <Input value={color} onChange={(event) => setColor(event.target.value)} aria-label="Color" className="w-28" />
        <Button type="submit">{editing ? "Save" : "Create"}</Button>
      </form>
      <ul>
        {statuses.map((status) => (
          <li key={status.id} className="flex items-center justify-between border-b border-border py-2 text-sm">
            <button
              type="button"
              className="text-left"
              onClick={() => {
                setEditing(status.id);
                setName(status.name);
                setCategory(status.category);
                setColor(status.color);
              }}
            >
              <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: status.color }} />
              {status.name} <span className="text-xs text-muted-foreground">{status.category}</span>
            </button>
            <Button size="sm" variant="ghost" disabled={status.inUse} onClick={() => void run(() => deleteProjectStatusAction(status.id))}>
              Delete
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
