"use client";

import { setRoadmapVisibilityAction, updateRoadmapAction } from "@/lib/actions";
import type { PublicRoadmapRecord, RoadmapFlag } from "@cline/db";
import { Button, Input, Textarea, toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function RoadmapManager({
  roadmap,
  flags,
  isAdmin,
}: {
  roadmap: PublicRoadmapRecord;
  flags: { projects: RoadmapFlag[]; initiatives: RoadmapFlag[]; issues: RoadmapFlag[] };
  isAdmin: boolean;
}) {
  const router = useRouter();
  const [slug, setSlug] = useState(roadmap.slug);
  const [title, setTitle] = useState(roadmap.title);
  const [summary, setSummary] = useState(roadmap.summary);
  const [published, setPublished] = useState(roadmap.published);
  const [pending, setPending] = useState(false);

  async function save() {
    setPending(true);
    try {
      await updateRoadmapAction({ slug, title, summary, published });
      toast(published ? "Roadmap published" : "Roadmap saved");
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-xs text-muted-foreground">
        Public link {roadmap.published ? <a className="underline" href={`/p/${roadmap.slug}`}>{`/p/${roadmap.slug}`}</a> : "is hidden until an admin publishes it."} The page is read-only.
      </p>
      {isAdmin ? (
        <div className="flex flex-col gap-2">
          <Input value={title} onChange={(event) => setTitle(event.target.value)} aria-label="Title" />
          <Input value={slug} onChange={(event) => setSlug(event.target.value)} aria-label="Public slug" />
          <Textarea value={summary} onChange={(event) => setSummary(event.target.value)} aria-label="Summary" />
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={published} onChange={(event) => setPublished(event.target.checked)} />
            Published
          </label>
          <Button className="w-fit" disabled={pending} onClick={() => void save()}>
            Save roadmap
          </Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">An admin publishes the roadmap and chooses its public URL.</p>
      )}
      {([
        ["projects", "project"],
        ["initiatives", "initiative"],
        ["issues", "issue"],
      ] as const).map(([bucket, kind]) => (
        <section key={bucket}>
          <h2 className="text-sm font-medium capitalize">{bucket}</h2>
          <ul className="mt-2">
            {flags[bucket].map((item) => (
              <li key={item.id} className="flex items-center justify-between border-b border-border py-1 text-sm">
                <span>{item.label}</span>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={item.publicOnRoadmap}
                    onChange={(event) => {
                      void setRoadmapVisibilityAction({ kind, id: item.id, visible: event.target.checked })
                        .then(() => router.refresh())
                        .catch((error: unknown) => toast("Could not save", error instanceof Error ? error.message : "Could not save."));
                    }}
                  />
                  Public
                </label>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
