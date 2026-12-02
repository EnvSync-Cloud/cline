"use client";

import { cn, toast } from "@cline/ui";
import { Check, Copy } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { settingsButtonClass } from "./settings-card";

const PLACEHOLDER = "YOUR_PERSONAL_API_KEY";

function cursorSnippet(serverUrl: string) {
  return JSON.stringify(
    {
      mcpServers: {
        cline: {
          url: serverUrl,
          headers: { Authorization: `Bearer ${PLACEHOLDER}` },
        },
      },
    },
    null,
    2,
  );
}

function claudeDesktopSnippet(serverUrl: string) {
  return JSON.stringify(
    {
      mcpServers: {
        cline: {
          command: "npx",
          args: ["-y", "mcp-remote", serverUrl, "--header", `Authorization: Bearer ${PLACEHOLDER}`],
        },
      },
    },
    null,
    2,
  );
}

export function McpConnectClient({ serverUrl }: { serverUrl: string }) {
  const [tab, setTab] = useState<"cursor" | "claude">("cursor");
  const [copied, setCopied] = useState<"url" | "json" | null>(null);
  const snippet = tab === "cursor" ? cursorSnippet(serverUrl) : claudeDesktopSnippet(serverUrl);

  async function copy(kind: "url" | "json", text: string, ok: string) {
    await navigator.clipboard.writeText(text);
    toast(ok);
    setCopied(kind);
    window.setTimeout(() => setCopied((current) => (current === kind ? null : current)), 1500);
  }

  return (
    <section data-testid="mcp-connect-client">
      <div className="mb-2 px-0.5">
        <h2 className="text-[13px] font-medium text-foreground">Connect your AI client</h2>
        <p className="mt-0.5 text-[12px] text-muted-foreground">Point Cursor or Claude Desktop at this workspace over MCP. Tools use your permissions.</p>
      </div>
      <div className="overflow-hidden rounded-xl border border-[#23242a] bg-[#141518]">
        <div className="flex min-h-[44px] items-center justify-between gap-4 border-b border-[#23242a] px-4 py-2.5">
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-[#e6e6e8]">Server URL</div>
            <p className="mt-0.5 truncate font-mono text-[12px] text-[#8a8b91]" data-testid="mcp-server-url">
              {serverUrl}
            </p>
          </div>
          <button type="button" className={cn(settingsButtonClass, "h-7 px-2.5")} onClick={() => void copy("url", serverUrl, "Copied")} aria-label="Copy server URL">
            {copied === "url" ? <Check /> : <Copy />}
            {copied === "url" ? "Copied" : "Copy"}
          </button>
        </div>
        <div className="flex min-h-[44px] items-center justify-between gap-4 border-b border-[#23242a] px-4 py-2.5">
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-[#e6e6e8]">Transport</div>
            <p className="mt-0.5 text-[12px] text-[#8a8b91]">Streamable HTTP</p>
          </div>
        </div>
        <div className="flex min-h-[44px] items-center justify-between gap-4 border-b border-[#23242a] px-4 py-2.5">
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-[#e6e6e8]">Authentication</div>
            <p className="mt-0.5 text-[12px] leading-snug text-[#8a8b91]">
              <span className="font-mono text-[11px] text-[#c9c9cc]">Authorization: Bearer cln_pat_…</span> from a{" "}
              <Link href="/settings/account/security" className="text-[#a5b4fc] hover:underline">
                Personal API key
              </Link>
              . OAuth tokens (<span className="font-mono text-[11px] text-[#c9c9cc]">cln_oat_</span>) also work.
            </p>
          </div>
          <Link href="/settings/account/security" className={cn(settingsButtonClass, "h-7 px-2.5")}>
            Create key
          </Link>
        </div>
        <div className="px-4 py-3">
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <div className="inline-flex rounded-[6px] border border-[#23242a] bg-[#1a1b1e] p-0.5" role="tablist" aria-label="Client config">
              {(
                [
                  ["cursor", "Cursor"],
                  ["claude", "Claude Desktop"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  className={cn(
                    "h-6 rounded-[5px] px-2 text-[12px] font-medium transition-colors",
                    tab === id ? "bg-[#26272c] text-[#e6e6e8]" : "text-[#8a8b91] hover:text-[#e6e6e8]",
                  )}
                  onClick={() => setTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button type="button" className={cn(settingsButtonClass, "h-7 px-2.5")} onClick={() => void copy("json", snippet, "Copied JSON")} aria-label="Copy JSON">
              {copied === "json" ? <Check /> : <Copy />}
              {copied === "json" ? "Copied" : "Copy JSON"}
            </button>
          </div>
          {tab === "claude" ? (
            <p className="mb-2 text-[12px] leading-snug text-[#8a8b91]">
              Claude Desktop’s config file only launches local stdio processes, so this uses <span className="font-mono text-[11px] text-[#c9c9cc]">mcp-remote</span> to speak Streamable HTTP. Paste it into{" "}
              <span className="font-mono text-[11px] text-[#c9c9cc]">claude_desktop_config.json</span> and replace the placeholder with your key.
            </p>
          ) : (
            <p className="mb-2 text-[12px] leading-snug text-[#8a8b91]">
              Add this to <span className="font-mono text-[11px] text-[#c9c9cc]">~/.cursor/mcp.json</span> or <span className="font-mono text-[11px] text-[#c9c9cc]">.cursor/mcp.json</span>, then replace the placeholder with your key.
            </p>
          )}
          <pre
            data-testid="mcp-client-snippet"
            className="overflow-x-auto rounded-[8px] border border-[#23242a] bg-[#0f1012] px-3 py-2.5 font-mono text-[12px] leading-relaxed text-[#c9c9cc]"
          >
            {snippet}
          </pre>
        </div>
      </div>
    </section>
  );
}

/** Compact pointer to the member-facing MCP setup page. */
export function McpConnectHint({ className }: { className?: string } = {}) {
  return (
    <section data-testid="mcp-connect-hint" className={className}>
      <div className="overflow-hidden rounded-xl border border-[#23242a] bg-[#141518]">
        <div className="flex min-h-[44px] items-center justify-between gap-4 px-4 py-2.5">
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-[#e6e6e8]">Connect your AI client</div>
            <p className="mt-0.5 text-[12px] leading-snug text-[#8a8b91]">Point Cursor or Claude Desktop at this workspace over MCP. Tools use your permissions.</p>
          </div>
          <Link href="/settings/integrations/mcp" className={cn(settingsButtonClass, "h-7 px-2.5")}>
            View setup
          </Link>
        </div>
      </div>
    </section>
  );
}

