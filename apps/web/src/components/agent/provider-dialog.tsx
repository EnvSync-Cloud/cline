"use client";

import { AGENT_PRESET_INFO, AGENT_PRESETS, type AgentPreset, type AgentProviderPublic, type AgentToolMode } from "@/lib/agent/presets";
import { cn } from "@cline/ui";
import { useEffect, useId, useState } from "react";

const inputClass = "h-8 w-full rounded-md border border-white/[0.06] bg-surface-base px-2 text-[13px] text-foreground outline-none focus:border-white/20";

export function ProviderDialog({
  open,
  provider,
  onClose,
  onSaved,
}: {
  open: boolean;
  provider: AgentProviderPublic | null;
  onClose: () => void;
  onSaved: (next: AgentProviderPublic) => void;
}) {
  const titleId = useId();
  const [preset, setPreset] = useState<AgentPreset>("openai");
  const [baseUrl, setBaseUrl] = useState(AGENT_PRESET_INFO.openai.baseUrl);
  const [model, setModel] = useState(AGENT_PRESET_INFO.openai.models[0] ?? "");
  const [apiKey, setApiKey] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [toolMode, setToolMode] = useState<AgentToolMode>("tools");
  const [models, setModels] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<"save" | "test" | "models" | "remove" | null>(null);

  useEffect(() => {
    if (!open) return;
    const nextPreset = provider?.preset ?? "openai";
    setPreset(nextPreset);
    setBaseUrl(provider?.baseUrl || AGENT_PRESET_INFO[nextPreset].baseUrl);
    setModel(provider?.model || AGENT_PRESET_INFO[nextPreset].models[0] || "");
    setToolMode(provider?.toolMode ?? "tools");
    setModels(provider?.suggestions ?? AGENT_PRESET_INFO[nextPreset].models);
    setApiKey("");
    setReplacing(false);
    setNotice("");
  }, [open, provider]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  const masked = Boolean(provider?.hasKey && provider.preset === preset && !replacing);
  const listId = `${titleId}-models`;

  function choosePreset(next: AgentPreset) {
    setPreset(next);
    setBaseUrl(AGENT_PRESET_INFO[next].baseUrl);
    setModel(AGENT_PRESET_INFO[next].models[0] || "");
    setModels(AGENT_PRESET_INFO[next].models);
    setReplacing(true);
  }

  async function readJson(response: Response) {
    return (await response.json().catch(() => ({}))) as { message?: string; error?: string; models?: string[]; ok?: boolean };
  }

  async function testConnection() {
    setBusy("test");
    setNotice("");
    try {
      const response = await fetch("/api/agent/provider/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preset, baseUrl, model, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) }),
      });
      const body = await readJson(response);
      setNotice(body.message || (response.ok ? "Connected." : "Could not reach the provider."));
    } catch {
      setNotice("Could not reach the provider.");
    } finally {
      setBusy(null);
    }
  }

  async function fetchModels() {
    setBusy("models");
    setNotice("");
    try {
      const response = await fetch("/api/agent/provider/models", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preset, baseUrl, model, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) }),
      });
      const body = await readJson(response);
      if (!response.ok) {
        setNotice(body.message || "Could not fetch models.");
        return;
      }
      const next = body.models ?? [];
      setModels(next);
      setNotice(next.length ? `Found ${next.length} models.` : "The provider returned no models.");
      if (next[0] && !model) setModel(next[0]);
    } catch {
      setNotice("Could not fetch models.");
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    setBusy("save");
    setNotice("");
    try {
      const response = await fetch("/api/agent/provider", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preset, baseUrl, model, toolMode, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) }),
      });
      const body = (await response.json().catch(() => null)) as AgentProviderPublic | { message?: string } | null;
      if (!response.ok || !body || !("configured" in body)) {
        setNotice(body && "message" in body && body.message ? body.message : "Could not save the provider.");
        return;
      }
      onSaved(body);
      onClose();
    } catch {
      setNotice("Could not save the provider.");
    } finally {
      setBusy(null);
    }
  }

  async function removeKey() {
    setBusy("remove");
    setNotice("");
    try {
      const response = await fetch("/api/agent/provider", { method: "DELETE" });
      const body = (await response.json().catch(() => null)) as AgentProviderPublic | { message?: string } | null;
      if (!response.ok || !body || !("hasKey" in body)) {
        setNotice(body && "message" in body && body.message ? body.message : "Could not remove the key.");
        return;
      }
      onSaved(body);
      setReplacing(true);
      setApiKey("");
    } catch {
      setNotice("Could not remove the key.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 py-16" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-[440px] rounded-xl border border-white/[0.06] bg-surface-panel p-4 text-[13px] shadow-xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 id={titleId} className="text-[15px] font-medium">
          Model provider
        </h2>
        <div className="mt-4 flex flex-col gap-3">
          <label className="block">
            <span className="mb-1 block text-[12px] text-muted-foreground">Provider</span>
            <select className={inputClass} value={preset} onChange={(event) => choosePreset(event.target.value as AgentPreset)}>
              {AGENT_PRESETS.map((item) => (
                <option key={item} value={item}>
                  {AGENT_PRESET_INFO[item].label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[12px] text-muted-foreground">Base URL</span>
            <input className={inputClass} value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} spellCheck={false} autoComplete="off" />
          </label>
          <div>
            <span className="mb-1 block text-[12px] text-muted-foreground">API key</span>
            {masked ? (
              <div className="flex items-center gap-2">
                <span className="text-foreground">{provider?.apiKeyLast4 ? `•••• ${provider.apiKeyLast4}` : "••••••••"}</span>
                <button type="button" className="text-[12px] text-muted-foreground hover:text-foreground" onClick={() => setReplacing(true)}>
                  Replace
                </button>
                <button type="button" className="text-[12px] text-muted-foreground hover:text-foreground" onClick={() => void removeKey()} disabled={busy !== null}>
                  Remove
                </button>
              </div>
            ) : (
              <input className={inputClass} type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} autoComplete="off" spellCheck={false} />
            )}
            <p className="mt-1 text-[12px] text-muted-foreground">Stored encrypted. Only the last four characters are shown.</p>
          </div>
          <label className="block">
            <span className="mb-1 block text-[12px] text-muted-foreground">Model</span>
            <input className={inputClass} list={listId} value={model} onChange={(event) => setModel(event.target.value)} spellCheck={false} />
            <datalist id={listId}>
              {models.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </label>
          <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <input type="checkbox" checked={toolMode === "context"} onChange={(event) => setToolMode(event.target.checked ? "context" : "tools")} />
            Answer from a workspace snapshot instead of tools
          </label>
        </div>
        {notice ? <p className={cn("mt-3 text-[12px]", /connected|found/i.test(notice) ? "text-emerald-300" : "text-[#f2c94c]")}>{notice}</p> : null}
        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button type="button" className="h-7 rounded-md px-2 text-[13px] text-muted-foreground hover:bg-white/[0.04] hover:text-foreground disabled:opacity-50" onClick={() => void fetchModels()} disabled={busy !== null}>
              {busy === "models" ? "Fetching…" : "Fetch models"}
            </button>
            <button type="button" className="h-7 rounded-md px-2 text-[13px] text-muted-foreground hover:bg-white/[0.04] hover:text-foreground disabled:opacity-50" onClick={() => void testConnection()} disabled={busy !== null}>
              {busy === "test" ? "Testing…" : "Test connection"}
            </button>
          </div>
          <button type="button" className="h-7 rounded-md bg-[#5e6ad2] px-3 text-[13px] font-medium text-white disabled:opacity-50" onClick={() => void save()} disabled={busy !== null || !baseUrl.trim() || !model.trim()}>
            {busy === "save" ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
