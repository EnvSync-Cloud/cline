"use client";

import { setRoadmapVisibilityAction, updateRoadmapAction } from "@/lib/actions";
import type { PublicRoadmapRecord, RoadmapFlag } from "@cline/db";
import { cn, toast } from "@cline/ui";
import { Copy, ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { SettingsRow, SettingsSection, SettingsSwitch, settingsButtonClass, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";
import { SettingsShell, settingsTextareaClass } from "./settings-kit";

const BUCKETS = [
  ["projects", "project", "Projects"],
  ["initiatives", "initiative", "Initiatives"],
  ["issues", "issue", "Issues"],
] as const;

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
  const [origin, setOrigin] = useState("");
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  useEffect(() => setOrigin(window.location.origin), []);

  const dirty = slug !== roadmap.slug || title !== roadmap.title || summary !== roadmap.summary || published !== roadmap.published;
  const publicUrl = `${origin}/p/${roadmap.slug}`;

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

  function toggle(kind: "project" | "initiative" | "issue", item: RoadmapFlag, on: boolean) {
    setVisible((current) => ({ ...current, [item.id]: on }));
    void setRoadmapVisibilityAction({ kind, id: item.id, visible: on })
      .then(() => router.refresh())
      .catch((error: unknown) => {
        setVisible((current) => ({ ...current, [item.id]: !on }));
        toast("Could not save", error instanceof Error ? error.message : "Could not save.");
      });
  }

  return (
    <SettingsShell title="Roadmap" description="Publish a read-only public roadmap. Every project, initiative and issue stays private until you make it public.">
      <SettingsSection title="Public page">
        <SettingsRow label="Title" description="Shown at the top of the public page">
          <input value={title} disabled={!isAdmin} onChange={(event) => setTitle(event.target.value)} aria-label="Title" className={cn(settingsInputClass, "w-[260px]")} />
        </SettingsRow>
        <SettingsRow label="URL slug" description="The address of the public page">
          <div className={cn(settingsInputClass, "flex w-[260px] items-center gap-0 px-0 focus-within:border-[#5e6ad2]")}>
            <span className="pl-2.5 text-[#6b6c72]">/p/</span>
            <input value={slug} disabled={!isAdmin} onChange={(event) => setSlug(event.target.value)} aria-label="Public slug" className="h-full min-w-0 flex-1 bg-transparent pr-2.5 outline-none" />
          </div>
        </SettingsRow>
        <div className="flex flex-col gap-1.5 px-4 py-3">
          <span className="text-[13px] font-medium text-foreground">Description</span>
          <textarea value={summary} disabled={!isAdmin} onChange={(event) => setSummary(event.target.value)} aria-label="Summary" rows={3} placeholder="What visitors should know about this roadmap…" className={settingsTextareaClass} />
        </div>
        <SettingsRow label="Published" description={published ? "Anyone with the link can view the roadmap" : "The public page is hidden"}>
          <SettingsSwitch label="Published" checked={published} disabled={!isAdmin} onCheckedChange={setPublished} />
        </SettingsRow>
        {roadmap.published ? (
          <SettingsRow label="Public link" description={publicUrl}>
            <button
              type="button"
              className={cn(settingsButtonClass, "h-7 px-2.5")}
              onClick={() => void navigator.clipboard.writeText(publicUrl).then(() => toast("Link copied"))}
            >
              <Copy /> Copy
            </button>
            <a href={`/p/${roadmap.slug}`} target="_blank" rel="noreferrer" className={cn(settingsButtonClass, "h-7 px-2.5")}>
              <ExternalLink /> Open
            </a>
          </SettingsRow>
        ) : null}
        {isAdmin ? (
          <div className="flex justify-end px-4 py-3">
            <button type="button" className={settingsPrimaryButtonClass} disabled={pending || !dirty} onClick={() => void save()}>
              Save
            </button>
          </div>
        ) : null}
      </SettingsSection>

      {BUCKETS.map(([bucket, kind, label]) => (
        <SettingsSection key={bucket} title={label} description={`${label} switched on appear on the public roadmap.`}>
          {flags[bucket].length === 0 ? (
            <p className="px-4 py-4 text-[13px] text-muted-foreground">No {label.toLowerCase()} yet.</p>
          ) : (
            flags[bucket].map((item) => (
              <div key={item.id} className="flex h-[44px] items-center justify-between gap-4 px-4">
                <span className="truncate text-[13px] text-foreground">{item.label}</span>
                <SettingsSwitch label={`Show ${item.label} publicly`} checked={visible[item.id] ?? item.publicOnRoadmap} disabled={!isAdmin} onCheckedChange={(on) => toggle(kind, item, on)} />
              </div>
            ))
          )}
        </SettingsSection>
      ))}
    </SettingsShell>
  );
}
