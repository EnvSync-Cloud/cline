"use client";

import { listMyAuthorizationsAction, revokeMyAuthorizationAction } from "@/lib/actions/oauth";
import type { AuthorizationView } from "@cline/db";
import { useEffect, useState } from "react";

const SCOPE_COPY: Record<string, string> = {
  read: "Read workspace data",
  write: "Update workspace data",
  "issues:create": "Create issues",
  "comments:create": "Post comments",
  admin: "Administer the workspace",
};

export function AuthorizedApps() {
  const [rows, setRows] = useState<AuthorizationView[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function load() {
    void listMyAuthorizationsAction()
      .then(setRows)
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load applications"));
  }

  useEffect(() => {
    load();
  }, []);

  if (error) return <p className="px-4 py-3 text-[13px] text-red-300">{error}</p>;
  if (!rows) return <p className="px-4 py-3 text-[13px] text-muted-foreground">Loading applications…</p>;
  if (rows.length === 0) return <p className="px-4 py-3 text-[13px] text-muted-foreground">No authorized applications</p>;

  return (
    <>
      {rows.map((row) => (
        <div key={row.id} className="border-t border-surface-hover px-4 py-3 first:border-t-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-foreground">
                {row.appName}
                {row.isAgent ? <span className="ml-2 rounded-full bg-[#5e6ad2]/15 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[#a5b4fc]">Agent</span> : null}
              </p>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                Authorized {new Date(row.createdAt).toLocaleDateString()} · Last used {row.lastUsedAt ? new Date(row.lastUsedAt).toLocaleString() : "never"}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button type="button" className="h-7 rounded-md px-2 text-[12px] text-muted-foreground hover:bg-white/[0.05] hover:text-foreground" onClick={() => setOpen((current) => (current === row.id ? null : row.id))}>
                Review scopes
              </button>
              <button
                type="button"
                className="h-7 rounded-md px-2 text-[12px] text-red-300 hover:bg-red-500/10"
                onClick={() => {
                  if (!window.confirm(`Revoke access for ${row.appName}?`)) return;
                  void revokeMyAuthorizationAction(row.id)
                    .then(load)
                    .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not revoke access"));
                }}
              >
                Revoke
              </button>
            </div>
          </div>
          {open === row.id ? (
            <ul className="mt-2 flex flex-col gap-1 text-[12px] text-muted-foreground">
              {row.scopes.map((scope) => (
                <li key={scope}>
                  <span className="text-foreground/80">{scope}</span> — {SCOPE_COPY[scope] ?? scope}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ))}
    </>
  );
}
