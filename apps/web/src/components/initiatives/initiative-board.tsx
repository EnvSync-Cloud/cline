"use client";

import { createInitiativeAction, createInitiativeUpdateAction, linkInitiativeProjectsAction, linkSubInitiativeAction, unlinkSubInitiativeAction, updateInitiativeAction } from "@/lib/actions";
import { HEALTH_VALUES, INITIATIVE_STATUSES, type HealthValue, type InitiativeStatus } from "@cline/config/constants";
import type { InitiativeRecord, InitiativeUpdateRecord, MemberItem, ProjectItem } from "@cline/db";
import { Button, HealthBadge, Input, ProgressRing, Textarea, toast } from "@cline/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const field = "h-8 rounded-md border border-border bg-card px-2 text-xs";

export function InitiativeList({ initiatives }: { initiatives: InitiativeRecord[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <div className="mx-auto max-w-3xl px-6 py-6">
      <form
        className="mb-4 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setPending(true);
          void createInitiativeAction({ name })
            .then((created) => {
              setName("");
              router.push(`/initiatives/${created.id}`);
            })
            .catch((error: unknown) => toast("Could not create", error instanceof Error ? error.message : "Could not create."))
            .finally(() => setPending(false));
        }}
      >
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Initiative name" required />
        <Button type="submit" disabled={pending}>
          Create
        </Button>
      </form>
      <ul className="flex flex-col">
        {initiatives.map((initiative) => (
          <li key={initiative.id} className="flex items-center justify-between gap-3 border-b border-border py-3">
            <div>
              <Link href={`/initiatives/${initiative.id}`} className="text-sm hover:underline">
                {initiative.name}
              </Link>
              <p className="text-xs text-muted-foreground">
                {initiative.status} · <HealthBadge health={initiative.health} /> · {initiative.childIds.length} sub-initiatives
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs tabular-nums">
              <ProgressRing value={initiative.percentComplete} />
              {initiative.percentComplete}%
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function InitiativeEditor({
  initiative,
  initiatives,
  projects,
  members,
  updates,
}: {
  initiative: InitiativeRecord;
  initiatives: InitiativeRecord[];
  projects: ProjectItem[];
  members: MemberItem[];
  updates: InitiativeUpdateRecord[];
}) {
  const router = useRouter();
  const [name, setName] = useState(initiative.name);
  const [description, setDescription] = useState(initiative.description);
  const [status, setStatus] = useState<InitiativeStatus>(initiative.status);
  const [health, setHealth] = useState<HealthValue>(initiative.health);
  const [ownerId, setOwnerId] = useState(initiative.ownerId ?? "");
  const [targetDate, setTargetDate] = useState(initiative.targetDate ?? "");
  const [projectIds, setProjectIds] = useState(initiative.projectIds);
  const [childId, setChildId] = useState("");
  const [body, setBody] = useState("");
  const [updateHealth, setUpdateHealth] = useState<HealthValue>(initiative.health === "none" ? "on_track" : initiative.health);
  const [visible, setVisible] = useState(initiative.publicOnRoadmap);
  const [pending, setPending] = useState(false);
  const byId = new Map(initiatives.map((item) => [item.id, item]));

  async function run(work: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await work();
      toast(ok);
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-6">
      <div className="flex items-center justify-between">
        <Input value={name} onChange={(event) => setName(event.target.value)} aria-label="Name" />
        <div className="ml-3 flex items-center gap-2 text-xs">
          <ProgressRing value={initiative.percentComplete} size={28} />
          {initiative.doneCount}/{initiative.issueCount}
        </div>
      </div>
      <Textarea value={description} onChange={(event) => setDescription(event.target.value)} aria-label="Description" />
      <div className="grid gap-3 md:grid-cols-2">
        <select className={field} value={status} onChange={(event) => setStatus(event.target.value as InitiativeStatus)} aria-label="Status">
          {INITIATIVE_STATUSES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select className={field} value={ownerId} onChange={(event) => setOwnerId(event.target.value)} aria-label="Owner">
          <option value="">No owner</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name || member.email}
            </option>
          ))}
        </select>
        <input type="date" className={field} value={targetDate.slice(0, 10)} onChange={(event) => setTargetDate(event.target.value)} aria-label="Target date" />
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} />
          Public roadmap
        </label>
      </div>
      <Button
        className="w-fit"
        disabled={pending}
        onClick={() =>
          void run(
            () =>
              Promise.all([
                updateInitiativeAction({ id: initiative.id, name, description, status, health, ownerId: ownerId || null, targetDate: targetDate || null, publicOnRoadmap: visible }),
                linkInitiativeProjectsAction(initiative.id, projectIds),
              ]),
            "Initiative saved",
          )
        }
      >
        Save
      </Button>
      <section>
        <h2 className="text-sm font-medium">Projects</h2>
        <div className="mt-2 flex flex-col gap-1 text-sm">
          {projects.map((project) => (
            <label key={project.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={projectIds.includes(project.id)}
                onChange={(event) => setProjectIds((current) => (event.target.checked ? [...current, project.id] : current.filter((id) => id !== project.id)))}
              />
              {project.name}
            </label>
          ))}
        </div>
      </section>
      <section>
        <h2 className="text-sm font-medium">Sub-initiatives</h2>
        <p className="mt-1 text-xs text-muted-foreground">Nesting stops at five levels. An initiative can have more than one parent.</p>
        <ul className="mt-2 flex flex-col gap-1 text-sm">
          {initiative.parentIds.map((id) => (
            <li key={id} className="text-xs text-muted-foreground">
              Parent: <Link href={`/initiatives/${id}`}>{byId.get(id)?.name ?? id}</Link>
            </li>
          ))}
          {initiative.childIds.map((id) => (
            <li key={id} className="flex items-center justify-between">
              <Link href={`/initiatives/${id}`}>{byId.get(id)?.name ?? id}</Link>
              <Button size="sm" variant="ghost" onClick={() => void run(() => unlinkSubInitiativeAction(initiative.id, id), "Unlinked")}>
                Unlink
              </Button>
            </li>
          ))}
        </ul>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!childId) return;
            void run(() => linkSubInitiativeAction(initiative.id, childId), "Linked");
          }}
        >
          <select className={field} value={childId} onChange={(event) => setChildId(event.target.value)} aria-label="Sub-initiative">
            <option value="">Add a sub-initiative</option>
            {initiatives
              .filter((item) => item.id !== initiative.id && !initiative.childIds.includes(item.id))
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
          </select>
          <Button type="submit" size="sm" disabled={pending || !childId}>
            Link
          </Button>
        </form>
      </section>
      <section>
        <h2 className="text-sm font-medium">Updates</h2>
        <form
          className="mt-2 flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await createInitiativeUpdateAction({ initiativeId: initiative.id, health: updateHealth, bodyMd: body });
              setBody("");
              setHealth(updateHealth);
            }, "Update posted");
          }}
        >
          <select className={field} value={updateHealth} onChange={(event) => setUpdateHealth(event.target.value as HealthValue)}>
            {HEALTH_VALUES.filter((item) => item !== "none").map((item) => (
              <option key={item} value={item}>
                {item.replaceAll("_", " ")}
              </option>
            ))}
          </select>
          <Textarea value={body} onChange={(event) => setBody(event.target.value)} required placeholder="What changed" />
          <Button type="submit" size="sm" className="w-fit" disabled={pending}>
            Post update
          </Button>
        </form>
        <ul className="mt-3 flex flex-col gap-2">
          {updates.map((update) => (
            <li key={update.id} className="rounded-md border border-border px-3 py-2 text-sm">
              <HealthBadge health={update.health} /> <span className="text-xs text-muted-foreground">{update.createdAt.slice(0, 10)}</span>
              <p className="mt-1 whitespace-pre-wrap">{update.bodyMd}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
