"use client";

import { ObjectAsk } from "@/components/agent/object-ask";
import { Crumb, PillTab, SubHeader, TopBar } from "@/components/linear/chrome";
import { deleteRoadmapViewAction, publishRoadmapViewAction, saveRoadmapViewAction, updateRoadmapItemAction } from "@/lib/actions";
import type { RoadmapItem, RoadmapLayout, RoadmapViewRecord } from "@cline/db";
import { cn, toast } from "@cline/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const COLUMNS = [
  { id: "now", label: "Now" },
  { id: "next", label: "Next" },
  { id: "later", label: "Later" },
] as const;

const field = "h-7 rounded-md border border-border bg-card px-2 text-[12px]";

type Option = { id: string; name: string };
type TeamOption = Option & { key: string };

function hrefFor(layout: RoadmapLayout, viewId: string, filters: { teamId?: string | null; projectId?: string | null; initiativeId?: string | null; labelId?: string | null }) {
  const params = new URLSearchParams();
  if (layout !== "columns") params.set("layout", layout);
  if (viewId) params.set("view", viewId);
  if (filters.teamId) params.set("team", filters.teamId);
  if (filters.projectId) params.set("project", filters.projectId);
  if (filters.initiativeId) params.set("initiative", filters.initiativeId);
  if (filters.labelId) params.set("label", filters.labelId);
  const query = params.toString();
  return query ? `/roadmap?${query}` : "/roadmap";
}

export function RoadmapBoard({
  items,
  views,
  roadmap,
  layout,
  viewId,
  filters,
  teams,
  projects,
  initiatives,
  labels,
}: {
  items: RoadmapItem[];
  views: RoadmapViewRecord[];
  roadmap: { slug: string; title: string; published: boolean };
  layout: RoadmapLayout;
  viewId: string;
  filters: { teamId: string | null; projectId: string | null; initiativeId: string | null; labelId: string | null };
  teams: TeamOption[];
  projects: Option[];
  initiatives: Option[];
  labels: Option[];
}) {
  const router = useRouter();
  const [name, setName] = useState(views.find((view) => view.id === viewId)?.name ?? "");
  const [pending, setPending] = useState(false);
  const selected = views.find((view) => view.id === viewId) ?? null;

  function go(next: Partial<{ layout: RoadmapLayout; viewId: string; teamId: string; projectId: string; initiativeId: string; labelId: string }>) {
    router.push(
      hrefFor(next.layout ?? layout, next.viewId ?? viewId, {
        teamId: next.teamId ?? filters.teamId,
        projectId: next.projectId ?? filters.projectId,
        initiativeId: next.initiativeId ?? filters.initiativeId,
        labelId: next.labelId ?? filters.labelId,
      }),
    );
  }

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

  function saveView() {
    const label = name.trim() || selected?.name || "Roadmap view";
    void run(async () => {
      const view = await saveRoadmapViewAction({
        id: selected?.id,
        name: label,
        layout,
        teamId: filters.teamId,
        projectId: filters.projectId,
        initiativeId: filters.initiativeId,
        labelId: filters.labelId,
      });
      setName(view.name);
      go({ viewId: view.id });
    }, "View saved");
  }

  const groups = layout === "timeline" ? timelineGroups(items) : null;

  return (
    <section className="flex min-h-screen flex-col bg-surface-base">
      <TopBar actions={<>
        <ObjectAsk kind="roadmap" contextId={viewId || "planner"} playbooks={["docs"]} />
        {roadmap.published ? <Link href={`/p/${roadmap.slug}`} className="text-[12px] text-muted-foreground hover:text-foreground">Public page</Link> : <Link href="/settings/features/roadmap" className="text-[12px] text-muted-foreground hover:text-foreground">Publish settings</Link>}
      </>}>
        <Crumb current>Roadmap</Crumb>
      </TopBar>
      <SubHeader
        actions={
          <div className="flex items-center gap-1">
            <PillTab href={hrefFor("columns", viewId, filters)} active={layout === "columns"}>Columns</PillTab>
            <PillTab href={hrefFor("timeline", viewId, filters)} active={layout === "timeline"}>Timeline</PillTab>
            <PillTab href={hrefFor("list", viewId, filters)} active={layout === "list"}>List</PillTab>
          </div>
        }
      >
        <Filter label="Team" value={filters.teamId ?? ""} onChange={(teamId) => go({ teamId, viewId: "" })} options={teams.map((team) => ({ id: team.id, name: `${team.key} ${team.name}` }))} />
        <Filter label="Project" value={filters.projectId ?? ""} onChange={(projectId) => go({ projectId, viewId: "" })} options={projects} />
        <Filter label="Initiative" value={filters.initiativeId ?? ""} onChange={(initiativeId) => go({ initiativeId, viewId: "" })} options={initiatives} />
        <Filter label="Label" value={filters.labelId ?? ""} onChange={(labelId) => go({ labelId, viewId: "" })} options={labels} />
      </SubHeader>
      <div className="flex flex-wrap items-center gap-2 border-b border-border/70 px-4 py-2">
        <select
          className={field}
          aria-label="Saved view"
          value={viewId}
          onChange={(event) => {
            const view = views.find((item) => item.id === event.target.value);
            if (!view) {
              setName("");
              router.push(hrefFor(layout, "", {}));
              return;
            }
            setName(view.name);
            router.push(hrefFor(view.layout, view.id, view));
          }}
        >
          <option value="">Unsaved view</option>
          {views.map((view) => (
            <option key={view.id} value={view.id}>
              {view.name}
              {view.published ? " · published" : ""}
            </option>
          ))}
        </select>
        <input className={field} value={name} onChange={(event) => setName(event.target.value)} placeholder="View name" aria-label="View name" />
        <button type="button" className={field} disabled={pending} onClick={saveView}>Save view</button>
        <button
          type="button"
          className={field}
          disabled={pending || !selected}
          onClick={() => selected && void run(() => publishRoadmapViewAction(selected.id), "Published view updated")}
        >
          Use as published view
        </button>
        {selected ? (
          <button type="button" className={cn(field, "text-muted-foreground")} disabled={pending} onClick={() => void run(() => deleteRoadmapViewAction(selected.id).then(() => go({ viewId: "" })), "View deleted")}>
            Delete
          </button>
        ) : null}
        {selected?.published ? <span className="text-[12px] text-muted-foreground">This view is what /p/{roadmap.slug} shows.</span> : null}
      </div>
      {items.length === 0 ? <p className="px-6 py-16 text-center text-[13px] text-muted-foreground">Nothing matches. Clear a filter, or opt a project, initiative, or issue onto the roadmap.</p> : null}
      {layout === "columns" && items.length > 0 ? (
        <div className="grid flex-1 gap-3 p-4 md:grid-cols-3">
          {COLUMNS.map((column) => (
            <section key={column.id} className="min-w-0 rounded-md border border-border/70 bg-card/40 p-2">
              <h2 className="px-1 py-1 text-[12px] font-medium text-muted-foreground">{column.label}</h2>
              <div className="flex flex-col gap-2">
                {items.filter((item) => item.column === column.id).map((item) => (
                  <Card key={`${item.kind}:${item.id}`} item={item} pending={pending} onSave={(patch) => run(() => updateRoadmapItemAction({ kind: item.kind, id: item.id, ...patch }), "Saved")} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : null}
      {layout === "timeline" && groups ? (
        <div className="flex flex-col gap-6 p-4">
          {groups.map((group) => (
            <section key={group.quarter}>
              <h2 className="text-[13px] font-medium">{group.quarter}</h2>
              <div className="mt-2 grid gap-2 md:grid-cols-2">
                {group.items.map((item) => (
                  <Card key={`${item.kind}:${item.id}`} item={item} pending={pending} onSave={(patch) => run(() => updateRoadmapItemAction({ kind: item.kind, id: item.id, ...patch }), "Saved")} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : null}
      {layout === "list" && items.length > 0 ? (
        <ul className="divide-y divide-border/70">
          {items.map((item) => (
            <li key={`${item.kind}:${item.id}`} className="px-4 py-3">
              <Card item={item} pending={pending} onSave={(patch) => run(() => updateRoadmapItemAction({ kind: item.kind, id: item.id, ...patch }), "Saved")} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function timelineGroups(items: RoadmapItem[]) {
  const groups = new Map<string, RoadmapItem[]>();
  for (const item of items) {
    const quarter = item.quarter || "Unscheduled";
    const list = groups.get(quarter) ?? [];
    list.push(item);
    groups.set(quarter, list);
  }
  return [...groups.entries()]
    .sort((a, b) => (a[0] === "Unscheduled" ? 1 : b[0] === "Unscheduled" ? -1 : a[0].localeCompare(b[0])))
    .map(([quarter, group]) => ({ quarter, items: group }));
}

function Filter({ label, value, options, onChange }: { label: string; value: string; options: Option[]; onChange: (id: string) => void }) {
  return (
    <select className={field} aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{label}</option>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.name}
        </option>
      ))}
    </select>
  );
}

function Card({ item, pending, onSave }: { item: RoadmapItem; pending: boolean; onSave: (patch: { column?: string; bucket?: string; quarter?: string; publicSummary?: string; publicOnRoadmap?: boolean }) => void }) {
  const [quarter, setQuarter] = useState(item.quarter);
  const [summary, setSummary] = useState(item.publicSummary);
  return (
    <article className="rounded-md border border-border bg-background p-2">
      <div className="flex items-start justify-between gap-2">
        <Link href={item.href} className="min-w-0 truncate text-[13px] hover:underline">
          {item.key ? <span className="text-muted-foreground">{item.key} </span> : null}
          {item.title}
        </Link>
        <span className="shrink-0 text-[11px] uppercase text-muted-foreground">{item.kind}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        <select className={field} aria-label={`Column for ${item.title}`} value={item.column} disabled={pending} onChange={(event) => onSave({ column: event.target.value })}>
          <option value="now">Now</option>
          <option value="next">Next</option>
          <option value="later">Later</option>
        </select>
        <select className={field} aria-label={`Bucket for ${item.title}`} value={item.bucket} disabled={pending} onChange={(event) => onSave({ bucket: event.target.value })}>
          <option value="">Bucket {item.publicBucket}</option>
          <option value="planned">Planned</option>
          <option value="building">Building</option>
          <option value="shipped">Shipped</option>
        </select>
        <input
          className={cn(field, "w-24")}
          aria-label={`Quarter for ${item.title}`}
          value={quarter}
          placeholder="2026 Q2"
          disabled={pending}
          onChange={(event) => setQuarter(event.target.value)}
          onBlur={() => {
            if (quarter !== item.quarter) onSave({ quarter });
          }}
        />
        <button type="button" className={field} disabled={pending} onClick={() => onSave({ publicOnRoadmap: !item.publicOnRoadmap })}>
          {item.publicOnRoadmap ? "Public" : "Private"}
        </button>
      </div>
      <input
        className={cn(field, "mt-1 w-full")}
        aria-label={`Public summary for ${item.title}`}
        value={summary}
        placeholder="Public summary"
        disabled={pending}
        onChange={(event) => setSummary(event.target.value)}
        onBlur={() => {
          if (summary !== item.publicSummary) onSave({ publicSummary: summary });
        }}
      />
    </article>
  );
}
