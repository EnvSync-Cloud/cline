"use client";

import { createDocAction, createDocFromTemplateAction, listDocTemplatesAction } from "@/lib/actions";
import type { DocTemplateRecord, ScopedDoc } from "@cline/db";
import { Button, EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Tabs, TabsContent, TabsList, TabsTrigger } from "@cline/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

type Group = { id: string; label: string; docs: ScopedDoc[]; projectId?: string | null; folderId?: string | null };

export function ScopeView({
  kind,
  title,
  summary,
  teamId,
  projectId,
  docs,
  members,
}: {
  kind: "team" | "project";
  title: string;
  summary: string;
  teamId?: string | null;
  projectId?: string | null;
  docs: ScopedDoc[];
  members: { id: string; name: string | null; email: string; role?: string }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [templates, setTemplates] = useState<DocTemplateRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const groups = useMemo(() => groupDocs(kind, docs), [kind, docs]);

  useEffect(() => {
    void listDocTemplatesAction(teamId).then(setTemplates).catch(() => setTemplates([]));
  }, [teamId]);

  async function create(group: Group, templateId?: string) {
    try {
      const doc = templateId
        ? await createDocFromTemplateAction({ templateId, teamId, projectId: group.projectId ?? projectId, folderId: group.folderId })
        : await createDocAction("Untitled", group.folderId ?? null, null, { teamId, projectId: group.projectId ?? projectId ?? null });
      router.push(`/docs/${doc.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the document");
    }
  }

  return (
    <section className="min-h-screen">
      <header className="flex h-12 items-center border-b border-border px-4">
        <h1 className="text-sm font-medium">{title}</h1>
      </header>
      <div className="px-4 py-4">
        <Tabs defaultValue="documents">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="documents">Documents</TabsTrigger>
            <TabsTrigger value="automations">Automations</TabsTrigger>
            <TabsTrigger value="members">Members</TabsTrigger>
          </TabsList>
          <TabsContent value="overview">
            <p className="mt-4 max-w-xl text-sm text-muted-foreground">{summary}</p>
            <p className="mt-2 text-xs text-muted-foreground">{docs.length} documents · {members.length} members</p>
          </TabsContent>
          <TabsContent value="documents">
            <div className="mt-4 flex flex-col gap-4">
              {groups.map((group) => {
                const expanded = open[group.id] !== false;
                return (
                  <section key={group.id} className="rounded-md border border-border">
                    <div className="flex items-center justify-between px-3 py-2">
                      <button type="button" className="text-sm" onClick={() => setOpen((current) => ({ ...current, [group.id]: !expanded }))}>
                        {expanded ? "▾" : "▸"} {group.label} <span className="text-xs text-muted-foreground">{group.docs.length}</span>
                      </button>
                      <div className="flex items-center gap-2">
                        {templates.length > 0 ? (
                          <select
                            className="h-7 rounded-md border border-border bg-card px-2 text-xs"
                            defaultValue=""
                            aria-label={`New document in ${group.label}`}
                            onChange={(event) => {
                              const templateId = event.target.value;
                              event.target.value = "";
                              if (templateId) void create(group, templateId);
                            }}
                          >
                            <option value="">Template…</option>
                            {templates.map((template) => (
                              <option key={template.id} value={template.id}>
                                {template.name}
                              </option>
                            ))}
                          </select>
                        ) : null}
                        <Button size="sm" variant="outline" onClick={() => void create(group)}>
                          +
                        </Button>
                      </div>
                    </div>
                    {expanded ? (
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Name</TableHead>
                            <TableHead>Created</TableHead>
                            <TableHead>Last edited</TableHead>
                            <TableHead>Owner</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {group.docs.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={4} className="text-muted-foreground">
                                No documents in this group.
                              </TableCell>
                            </TableRow>
                          ) : (
                            group.docs.map((doc) => (
                              <TableRow key={doc.id}>
                                <TableCell>
                                  <Link href={`/docs/${doc.id}`} className="hover:underline">
                                    {doc.icon ? `${doc.icon} ` : ""}
                                    {doc.title}
                                  </Link>
                                </TableCell>
                                <TableCell>{new Date(doc.createdAt).toLocaleDateString()}</TableCell>
                                <TableCell>{new Date(doc.updatedAt).toLocaleDateString()}</TableCell>
                                <TableCell>{doc.ownerName || doc.ownerEmail || "—"}</TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    ) : null}
                  </section>
                );
              })}
            </div>
            {error ? <p className="mt-3 text-xs text-destructive">{error}</p> : null}
          </TabsContent>
          <TabsContent value="automations">
            <EmptyState title="Automations" description="Workspace automations are available." action={<Link href="/automations" className="text-xs text-[#5e6ad2]">Open automations</Link>} />
          </TabsContent>
          <TabsContent value="members">
            <ul className="mt-4 flex flex-col gap-2">
              {members.length === 0 ? <li className="text-xs text-muted-foreground">No members to show.</li> : null}
              {members.map((member) => (
                <li key={member.id} className="text-sm">
                  {member.name || member.email}
                  <span className="ml-2 text-xs text-muted-foreground">{member.role || member.email}</span>
                </li>
              ))}
            </ul>
          </TabsContent>
        </Tabs>
      </div>
    </section>
  );
}

function groupDocs(kind: "team" | "project", docs: ScopedDoc[]): Group[] {
  const map = new Map<string, Group>();
  const ensure = (id: string, label: string, extra: Partial<Group>) => {
    const existing = map.get(id);
    if (existing) return existing;
    const group: Group = { id, label, docs: [], ...extra };
    map.set(id, group);
    return group;
  };
  if (docs.length === 0) {
    return [kind === "team" ? { id: "none", label: "No project", docs: [] } : { id: "none", label: "No folder", docs: [] }];
  }
  for (const doc of docs) {
    if (kind === "team") {
      const id = doc.projectId ?? "none";
      ensure(id, doc.projectName ?? "No project", { projectId: doc.projectId }).docs.push(doc);
    } else {
      const id = doc.folderId ?? "none";
      ensure(id, doc.folderName ?? "No folder", { folderId: doc.folderId, projectId: doc.projectId }).docs.push(doc);
    }
  }
  return [...map.values()];
}
