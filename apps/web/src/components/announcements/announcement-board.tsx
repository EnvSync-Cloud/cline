"use client";

import { createAnnouncementAction, markAnnouncementReadAction, pinAnnouncementAction } from "@/lib/actions";
import type { AnnouncementRecord } from "@cline/db";
import { Button, Input, Textarea, toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import ReactMarkdown from "react-markdown";

type Scope = "workspace" | "team" | "project";

export function AnnouncementBoard({
  items,
  scope,
  teamId,
  projectId,
  teams,
  projects,
}: {
  items: AnnouncementRecord[];
  scope: Scope;
  teamId: string | null;
  projectId: string | null;
  teams: { id: string; name: string }[];
  projects: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pinned, setPinned] = useState(false);
  const [nextScope, setNextScope] = useState<Scope>(scope);
  const [nextTeam, setNextTeam] = useState(teamId ?? teams[0]?.id ?? "");
  const [nextProject, setNextProject] = useState(projectId ?? projects[0]?.id ?? "");
  const [pending, setPending] = useState(false);

  async function run(work: () => Promise<unknown>, ok: string) {
    setPending(true);
    try {
      await work();
      toast(ok);
      router.refresh();
    } catch (error) {
      toast("Could not update announcements", error instanceof Error ? error.message : "Could not update announcements.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-6">
      <form
        className="flex flex-col gap-2 rounded-md border border-border p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await createAnnouncementAction({
              scope: nextScope,
              teamId: nextScope === "team" ? nextTeam : null,
              projectId: nextScope === "project" ? nextProject : null,
              title,
              bodyMd: body,
              pinned,
            });
            setTitle("");
            setBody("");
            setPinned(false);
          }, "Announcement posted");
        }}
      >
        <div className="flex flex-wrap gap-2">
          <select className="h-8 rounded-md border border-border bg-card px-2 text-xs" value={nextScope} onChange={(event) => setNextScope(event.target.value as Scope)} aria-label="Scope">
            <option value="workspace">Workspace</option>
            <option value="team">Team</option>
            <option value="project">Project</option>
          </select>
          {nextScope === "team" ? (
            <select className="h-8 rounded-md border border-border bg-card px-2 text-xs" value={nextTeam} onChange={(event) => setNextTeam(event.target.value)} aria-label="Team">
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          ) : null}
          {nextScope === "project" ? (
            <select className="h-8 rounded-md border border-border bg-card px-2 text-xs" value={nextProject} onChange={(event) => setNextProject(event.target.value)} aria-label="Project">
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          ) : null}
        </div>
        <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Title" aria-label="Title" />
        <Textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder="Markdown" aria-label="Body" />
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={pinned} onChange={(event) => setPinned(event.target.checked)} />
          Pin
        </label>
        <Button type="submit" disabled={pending || !title.trim()}>
          Post
        </Button>
      </form>
      <ul className="flex flex-col gap-3">
        {items.length === 0 ? <li className="text-sm text-muted-foreground">No announcements in this view.</li> : null}
        {items.map((item) => (
          <li key={item.id} className="rounded-md border border-border px-3 py-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-medium">
                  {item.pinned ? "Pinned · " : ""}
                  {item.title}
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  {item.scope}
                  {item.authorName ? ` · ${item.authorName}` : ""} · {new Date(item.createdAt).toLocaleString()}
                  {item.read ? "" : " · unread"}
                </p>
              </div>
              <div className="flex gap-1">
                {item.read ? null : (
                  <Button size="sm" variant="ghost" disabled={pending} onClick={() => void run(() => markAnnouncementReadAction(item.id), "Marked read")}>
                    Read
                  </Button>
                )}
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => void run(() => pinAnnouncementAction(item.id, !item.pinned), item.pinned ? "Unpinned" : "Pinned")}>
                  {item.pinned ? "Unpin" : "Pin"}
                </Button>
              </div>
            </div>
            {item.bodyMd ? (
              <div className="prose prose-invert mt-2 max-w-none text-sm">
                <ReactMarkdown>{item.bodyMd}</ReactMarkdown>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
