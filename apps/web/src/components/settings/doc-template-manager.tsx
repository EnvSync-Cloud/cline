"use client";

import { saveDocTemplateAction } from "@/lib/actions";
import type { DocTemplateRecord, TeamItem } from "@cline/db";
import { Button, Input, Textarea } from "@cline/ui";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function DocTemplateManager({ templates, teams }: { templates: DocTemplateRecord[]; teams: TeamItem[] }) {
  const router = useRouter();
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("");
  const [teamId, setTeamId] = useState("");
  const [plainText, setPlainText] = useState("");
  const [error, setError] = useState<string | null>(null);

  function load(template: DocTemplateRecord) {
    setId(template.id);
    setName(template.name);
    setDescription(template.description);
    setIcon(template.icon ?? "");
    setTeamId(template.teamId ?? "");
    setPlainText(template.plainText);
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
      <div>
        <button
          type="button"
          className="mb-2 text-xs text-muted-foreground hover:text-foreground"
          onClick={() => {
            setId("");
            setName("");
            setDescription("");
            setIcon("");
            setTeamId("");
            setPlainText("");
          }}
        >
          + Blank template
        </button>
        <ul>
          {templates.map((template) => (
            <li key={template.id}>
              <button type="button" className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-accent" onClick={() => load(template)}>
                {template.icon ? `${template.icon} ` : ""}
                {template.name}
              </button>
            </li>
          ))}
        </ul>
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void saveDocTemplateAction({ id: id || undefined, name, description, icon: icon || null, teamId: teamId || null, plainText })
            .then(() => {
              setError(null);
              router.refresh();
            })
            .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not save the template"));
        }}
      >
        <p className="text-xs text-muted-foreground">Blank templates store markdown that is copied into a new document. Save as template on a document keeps its BlockSuite snapshot.</p>
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Name" aria-label="Name" required />
        <Input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Description" aria-label="Description" />
        <div className="flex gap-2">
          <Input value={icon} onChange={(event) => setIcon(event.target.value)} placeholder="Icon" aria-label="Icon" className="w-28" />
          <select value={teamId} onChange={(event) => setTeamId(event.target.value)} className="h-8 flex-1 rounded-md border border-border bg-card px-2 text-xs" aria-label="Team">
            <option value="">Workspace</option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>
        </div>
        <Textarea value={plainText} onChange={(event) => setPlainText(event.target.value)} placeholder="Template body" aria-label="Body" rows={10} />
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
        <Button type="submit">Save document template</Button>
      </form>
    </div>
  );
}
