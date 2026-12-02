"use client";

import { cn, toast } from "@cline/ui";
import Link from "next/link";
import { useState } from "react";
import { settingsButtonClass } from "./settings-card";

function configPayload(serverUrl: string, mode: "oauth" | "pat") {
  if (mode === "oauth") return { url: serverUrl };
  return { url: serverUrl, headers: { Authorization: "Bearer YOUR_PERSONAL_API_KEY" } };
}

function b64(value: string) {
  return btoa(unescape(encodeURIComponent(value)));
}

function deeplink(serverUrl: string, mode: "oauth" | "pat") {
  const config = b64(JSON.stringify(configPayload(serverUrl, mode)));
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=cline&config=${encodeURIComponent(config)}`;
}

function webInstall(serverUrl: string, mode: "oauth" | "pat") {
  const config = b64(JSON.stringify(configPayload(serverUrl, mode)));
  return `https://cursor.com/en/install-mcp?name=cline&config=${encodeURIComponent(config)}`;
}

export function CursorMcpPanel({
  serverUrl,
  dcrEnabled,
  configured,
  probe,
}: {
  serverUrl: string;
  dcrEnabled: boolean;
  configured: boolean;
  probe: { ok: boolean; message: string; latencyMs: number; toolCount: number };
}) {
  const [mode, setMode] = useState<"oauth" | "pat">("oauth");
  const [marked, setMarked] = useState(configured);
  const [busy, setBusy] = useState(false);
  const snippet = JSON.stringify({ mcpServers: { cline: configPayload(serverUrl, mode) } }, null, 2);

  async function mark() {
    setBusy(true);
    try {
      const response = await fetch("/api/integrations/cursor-mcp/configure", { method: "POST" });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error || "Could not save.");
      setMarked(true);
      toast("Marked as configured");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-[8px] border border-[#24252a] bg-[#17181b] p-4">
        <h2 className="text-[13px] font-medium text-[#e6e6e8]">Install in Cursor</h2>
        <p className="mt-1 text-[12px] text-[#8a8b91]">One-click install uses a deeplink. The web link opens the same config on cursor.com.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href={deeplink(serverUrl, mode)} className={cn(settingsButtonClass, "h-8 px-3")}>Open in Cursor</a>
          <a href={webInstall(serverUrl, mode)} className={cn(settingsButtonClass, "h-8 px-3")} target="_blank" rel="noreferrer">Install on the web</a>
        </div>
      </section>
      <section className="rounded-[8px] border border-[#24252a] bg-[#17181b] p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[13px] font-medium text-[#e6e6e8]">.cursor/mcp.json</h2>
          <div className="flex gap-1 rounded-md border border-[#2b2c31] p-0.5 text-[12px]">
            <button type="button" className={cn("rounded px-2 py-1", mode === "oauth" ? "bg-[#2b2c31] text-[#e6e6e8]" : "text-[#8a8b91]")} onClick={() => setMode("oauth")}>OAuth</button>
            <button type="button" className={cn("rounded px-2 py-1", mode === "pat" ? "bg-[#2b2c31] text-[#e6e6e8]" : "text-[#8a8b91]")} onClick={() => setMode("pat")}>API key</button>
          </div>
        </div>
        <p className="mt-2 text-[12px] text-[#8a8b91]">
          {mode === "oauth"
            ? dcrEnabled
              ? "OAuth dynamic client registration is on at /api/oauth/register. Cursor can register itself; do not paste an existing token here."
              : "OAuth is available. Set FEATURE_DCR_REGISTRATION=1 so Cursor can register at /api/oauth/register, or use an API key."
            : "Create a personal API key and paste it locally. This page never shows existing keys."}{" "}
          <Link href="/settings/account/security" className="text-[#a5b4fc] hover:underline">API keys and OAuth apps</Link>
        </p>
        <pre className="mt-3 overflow-auto rounded-md border border-[#2b2c31] bg-[#1a1b1e] p-3 text-[12px] text-[#e6e6e8]">{snippet}</pre>
        <button type="button" className={cn(settingsButtonClass, "mt-3 h-8 px-3")} onClick={() => { void navigator.clipboard.writeText(snippet); toast("Copied"); }}>Copy JSON</button>
      </section>
      <section className="rounded-[8px] border border-[#24252a] bg-[#17181b] p-4">
        <h2 className="text-[13px] font-medium text-[#e6e6e8]">Live MCP status</h2>
        <p className={cn("mt-1 text-[12px]", probe.ok ? "text-[#7fd1a6]" : "text-red-400")}>{probe.message}</p>
        <p className="mt-1 text-[12px] text-[#8a8b91]">Reachable: {probe.ok ? "yes" : "no"} · Latency: {probe.latencyMs}ms · Tools: {probe.toolCount}</p>
        <button type="button" disabled={busy || marked} onClick={() => void mark()} className="mt-3 h-8 rounded-md bg-[#5e6ad2] px-3 text-[13px] text-white disabled:opacity-50">
          {marked ? "Configured" : "Mark as configured"}
        </button>
      </section>
    </div>
  );
}
