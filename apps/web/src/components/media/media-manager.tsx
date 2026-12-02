"use client";

import { deleteMediaAction, deleteOrphanedMediaAction, listMediaAction } from "@/lib/actions";
import { MEDIA_OWNER_TYPES } from "@cline/config";
import { useEffect, useState } from "react";
import { SettingsPage, settingsButtonClass, settingsDangerButtonClass, settingsInputClass } from "@/components/settings/settings-card";

type MediaRow = Awaited<ReturnType<typeof listMediaAction>>[number];

function sizeLabel(bytes: number | null) {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MediaManager({ admin }: { admin: boolean }) {
  const [rows, setRows] = useState<MediaRow[]>([]);
  const [mime, setMime] = useState("");
  const [ownerType, setOwnerType] = useState("");
  const [orphaned, setOrphaned] = useState(false);
  const [selected, setSelected] = useState<MediaRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    const next = await listMediaAction({
      mime: mime.trim() || undefined,
      ownerType: ownerType ? (ownerType as (typeof MEDIA_OWNER_TYPES)[number]) : undefined,
      orphaned: orphaned || undefined,
    });
    setRows(next);
    setSelected((current) => (current ? next.find((row) => row.id === current.id) ?? null : null));
  }

  useEffect(() => {
    void reload().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not list files"));
    // Filters apply when the user presses Filter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function remove(row: MediaRow) {
    const confirm = row.links.length === 0 || window.confirm(`This file is linked ${row.links.length} time(s). Delete it anyway?`);
    if (!confirm) return;
    setError(null);
    try {
      await deleteMediaAction(row.id, true);
      setSelected(null);
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete the file");
    }
  }

  return (
    <SettingsPage title="Media" description="Files stored for issues, documents, and the workspace. Deleting a linked file removes the object and later views say the file was removed.">
      {error ? <p className="text-[13px] text-red-300">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <input className={settingsInputClass} placeholder="image" value={mime} onChange={(event) => setMime(event.target.value)} aria-label="Type filter" />
        <select className={settingsInputClass} value={ownerType} onChange={(event) => setOwnerType(event.target.value)} aria-label="Owner kind">
          <option value="">Any owner</option>
          {MEDIA_OWNER_TYPES.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
          <input type="checkbox" checked={orphaned} onChange={(event) => setOrphaned(event.target.checked)} />
          Orphaned
        </label>
        <button type="button" className={settingsButtonClass} onClick={() => void reload().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not list files"))}>
          Filter
        </button>
        {admin ? (
          <button
            type="button"
            className={settingsDangerButtonClass}
            onClick={() => {
              if (!window.confirm("Delete every file that has no links?")) return;
              void deleteOrphanedMediaAction()
                .then(() => reload())
                .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not delete orphaned files"));
            }}
          >
            Delete orphaned
          </button>
        ) : null}
      </div>
      <div className="overflow-hidden rounded-lg border border-white/[0.07]">
        <table className="w-full text-left text-[13px]">
          <thead className="text-[12px] text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">Size</th>
              <th className="px-3 py-2 font-medium">Type</th>
              <th className="px-3 py-2 font-medium">Uploader</th>
              <th className="px-3 py-2 font-medium">Linked to</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="cursor-pointer border-t border-white/[0.06] hover:bg-white/[0.03]" onClick={() => setSelected(row)}>
                <td className="max-w-[220px] truncate px-3 py-2">{row.name}</td>
                <td className="px-3 py-2 text-muted-foreground">{sizeLabel(row.sizeBytes)}</td>
                <td className="px-3 py-2 text-muted-foreground">{row.mime || row.ownerType}</td>
                <td className="px-3 py-2 text-muted-foreground">{row.uploaderName || "—"}</td>
                <td className="px-3 py-2 text-muted-foreground">{row.orphaned ? "Orphaned" : row.links.map((link) => link.entityType).join(", ")}</td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td className="px-3 py-6 text-muted-foreground" colSpan={5}>
                  No files match.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {selected ? (
        <div className="rounded-lg border border-white/[0.07] bg-white/[0.025] p-4">
          <div className="text-[13px] font-medium">{selected.name}</div>
          <p className="mt-1 text-[12px] text-muted-foreground">
            {selected.mime} · {sizeLabel(selected.sizeBytes)} · {new Date(selected.createdAt).toLocaleString()}
          </p>
          {selected.mime.startsWith("image/") && !selected.deletedAt ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/media/${selected.id}`} alt="" className="mt-3 max-h-40 rounded-md" />
          ) : null}
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {selected.links.map((link) => (
              <li key={`${link.entityType}-${link.entityId}`} className="rounded-full border border-white/[0.08] px-2 py-0.5 text-[11px] text-muted-foreground">
                {link.entityType}
              </li>
            ))}
          </ul>
          <button type="button" className={`${settingsDangerButtonClass} mt-3`} onClick={() => void remove(selected)}>
            Delete
          </button>
        </div>
      ) : null}
    </SettingsPage>
  );
}
