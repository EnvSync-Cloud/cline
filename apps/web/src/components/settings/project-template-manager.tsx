"use client";

import { deleteProjectTemplateAction, saveProjectTemplateAction } from "@/lib/actions";
import { HEALTH_VALUES, PROJECT_PRIORITIES } from "@cline/config/constants";
import type { ProjectStatusRecord, ProjectTemplateRecord } from "@cline/db";
import { Button, Input, Textarea, toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

const field = "h-8 rounded-md border border-border bg-card px-2 text-xs";

export function ProjectTemplateManager({ templates, statuses }: { templates: ProjectTemplateRecord[]; statuses: ProjectStatusRecord[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [statusId, setStatusId] = useState("");
  const [priority, setPriority] = useState("none");
  const [health, setHealth] = useState("none");
  const [editing, setEditing] = useState<string | null>(null);

  async function run(work: () => Promise<unknown>) {
    try {
      await work();
      setEditing(null);
      setName("");
      setBody("");
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => saveProjectTemplateAction({ id: editing ?? undefined, name, bodyMd: body, defaults: { statusId: statusId || null, priority, health } }));
        }}
      >
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Template name" required />
        <Textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder="Summary copied onto new projects" />
        <div className="flex flex-wrap gap-2">
          <select className={field} value={statusId} onChange={(event) => setStatusId(event.target.value)} aria-label="Status">
            <option value="">Default status</option>
            {statuses.map((status) => (
              <option key={status.id} value={status.id}>
                {status.name}
              </option>
            ))}
          </select>
          <select className={field} value={priority} onChange={(event) => setPriority(event.target.value)}>
            {PROJECT_PRIORITIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <select className={field} value={health} onChange={(event) => setHealth(event.target.value)}>
            {HEALTH_VALUES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <Button type="submit">{editing ? "Save" : "Create"}</Button>
        </div>
      </form>
      <ul>
        {templates.map((template) => (
          <li key={template.id} className="flex items-center justify-between border-b border-border py-2 text-sm">
            <button
              type="button"
              onClick={() => {
                setEditing(template.id);
                setName(template.name);
                setBody(template.bodyMd);
                setStatusId(template.defaults.statusId ?? "");
                setPriority(template.defaults.priority ?? "none");
                setHealth(template.defaults.health ?? "none");
              }}
            >
              {template.name}
            </button>
            <Button size="sm" variant="ghost" onClick={() => void run(() => deleteProjectTemplateAction(template.id))}>
              Delete
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
