"use client";

import { reindexKnowledgeAction, saveKnowledgeSettingsAction } from "@/lib/actions";
import { cn, toast } from "@cline/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SettingsPage, SettingsRow, SettingsSection, SettingsSwitch, settingsInputClass, settingsPrimaryButtonClass } from "./settings-card";

export type KnowledgeSettingsView = {
  host: string;
  hasKey: boolean;
  model: string;
  includeComments: boolean;
  includeRestricted: boolean;
  dimensions: number | null;
  lastRun: {
    mode: string;
    model: string;
    status: string;
    chunks: number;
    deleted: number;
    sources: number;
    error: string | null;
    startedAt: string;
    finishedAt: string | null;
  } | null;
};

function when(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export function KnowledgeSettings({ settings, isAdmin }: { settings: KnowledgeSettingsView; isAdmin: boolean }) {
  const router = useRouter();
  const [host, setHost] = useState(settings.host);
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(settings.model);
  const [includeComments, setIncludeComments] = useState(settings.includeComments);
  const [includeRestricted, setIncludeRestricted] = useState(settings.includeRestricted);
  const [pending, setPending] = useState<"save" | "index" | null>(null);
  const last = settings.lastRun;

  async function save() {
    setPending("save");
    try {
      await saveKnowledgeSettingsAction({ host, apiKey, model, includeComments, includeRestricted });
      setApiKey("");
      toast("Knowledge settings saved");
      router.refresh();
    } catch (error) {
      toast("Could not save", error instanceof Error ? error.message : "Could not save.");
    } finally {
      setPending(null);
    }
  }

  async function reindex() {
    setPending("index");
    try {
      const result = await reindexKnowledgeAction();
      if (result.status === "ok") toast("Reindex finished", `${result.sources} sources, ${result.chunks} chunks.`);
      else toast("Reindex did not finish", result.error || result.status);
      router.refresh();
    } catch (error) {
      toast("Could not reindex", error instanceof Error ? error.message : "Could not reindex.");
    } finally {
      setPending(null);
    }
  }

  return (
    <SettingsPage
      title="Knowledge"
      description="Semantic search over documents, issues, and release notes. Keyword search stays in Postgres."
    >
      {isAdmin ? null : (
        <p className="text-[13px] text-muted-foreground">Only an admin can change the index. You can still read the last run.</p>
      )}
      <SettingsSection title="Pinecone" description="The API key is encrypted. A blank key keeps the one already saved.">
        <label className="flex flex-col gap-1.5 px-4 py-3">
          <span className="text-[13px] font-medium text-foreground">Host</span>
          <input
            value={host}
            disabled={!isAdmin || pending !== null}
            onChange={(event) => setHost(event.target.value)}
            placeholder="https://your-index.svc.region.pinecone.io"
            className={cn(settingsInputClass, "w-full")}
            autoComplete="off"
          />
        </label>
        <label className="flex flex-col gap-1.5 px-4 py-3">
          <span className="text-[13px] font-medium text-foreground">API key</span>
          <input
            type="password"
            value={apiKey}
            disabled={!isAdmin || pending !== null}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder={settings.hasKey ? "Saved. Leave blank to keep it." : "Pinecone API key"}
            className={cn(settingsInputClass, "w-full")}
            autoComplete="new-password"
          />
        </label>
      </SettingsSection>
      <SettingsSection
        title="Embeddings"
        description="Cloud reindex uses the signed-in admin's host and key from Agent. The chat model is not an embedding model. To keep document text on this machine, run pnpm index:local against a loopback embedder."
      >
        <label className="flex flex-col gap-1.5 px-4 py-3">
          <span className="text-[13px] font-medium text-foreground">Embedding model</span>
          <input
            value={model}
            disabled={!isAdmin || pending !== null}
            onChange={(event) => setModel(event.target.value)}
            placeholder="Model id on the agent provider"
            className={cn(settingsInputClass, "w-full")}
            autoComplete="off"
          />
          <a href="/agent" className="text-[12px] text-muted-foreground underline underline-offset-2 hover:text-foreground">
            Open Agent to connect the provider
          </a>
        </label>
        <SettingsRow label="Include issue comments" description="Keyword search already covers comments. Embeddings include them only when this is on.">
          <SettingsSwitch label="Include issue comments" checked={includeComments} disabled={!isAdmin || pending !== null} onCheckedChange={setIncludeComments} />
        </SettingsRow>
        <SettingsRow label="Include restricted documents" description="Off by default. Opted-in documents stay out of the public namespace, and search still checks who can open them.">
          <SettingsSwitch label="Include restricted documents" checked={includeRestricted} disabled={!isAdmin || pending !== null} onCheckedChange={setIncludeRestricted} />
        </SettingsRow>
      </SettingsSection>
      <SettingsSection title="Last run" description={settings.dimensions ? `Index width ${settings.dimensions}. A new width needs a Pinecone index of that size.` : "No width stored yet."}>
        {last ? (
          <div className="flex flex-col gap-1 px-4 py-3 text-[13px]">
            <p className="text-foreground">
              <span className="font-medium capitalize">{last.status}</span>
              <span className="text-muted-foreground"> · {last.mode}{last.model ? ` · ${last.model}` : ""}</span>
            </p>
            <p className="text-[12px] text-muted-foreground">
              {last.sources} sources · {last.chunks} chunks · {last.deleted} removed · started {when(last.startedAt)}
              {last.finishedAt ? ` · finished ${when(last.finishedAt)}` : ""}
            </p>
            {last.error ? <p className="text-[12px] text-red-300">{last.error}</p> : null}
          </div>
        ) : (
          <p className="px-4 py-3 text-[13px] text-muted-foreground">No index has run yet.</p>
        )}
      </SettingsSection>
      {isAdmin ? (
        <div className="flex items-center gap-2">
          <button type="button" className={settingsPrimaryButtonClass} disabled={pending !== null} onClick={() => void save()}>
            {pending === "save" ? "Saving…" : "Save"}
          </button>
          <button type="button" className={settingsPrimaryButtonClass} disabled={pending !== null} onClick={() => void reindex()}>
            {pending === "index" ? "Reindexing…" : "Reindex"}
          </button>
        </div>
      ) : null}
    </SettingsPage>
  );
}
