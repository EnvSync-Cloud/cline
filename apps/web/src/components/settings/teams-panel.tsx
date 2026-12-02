"use client";

import { createTeamAction } from "@/lib/actions";
import type { TeamTreeNode } from "@cline/db";
import { Badge, Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea, toast } from "@cline/ui";
import Link from "next/link";
import { useMemo, useState } from "react";

function suggestKey(name: string): string {
  const letters = name.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return letters.length >= 2 ? letters.slice(0, 4) : "TM";
}

function flatten(nodes: TeamTreeNode[], depth = 0): { team: TeamTreeNode; depth: number }[] {
  return nodes.flatMap((node) => [{ team: node, depth }, ...flatten(node.children, depth + 1)]);
}

export function TeamsPanel({ tree }: { tree: TeamTreeNode[] }) {
  const rows = useMemo(() => flatten(tree), [tree]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [keyTouched, setKeyTouched] = useState(false);
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"public" | "restricted" | "private">("public");
  const [parentTeamId, setParentTeamId] = useState("");
  const [pending, setPending] = useState(false);
  const shown = rows.filter((row) => {
    const haystack = `${row.team.name} ${row.team.key} ${row.team.description}`.toLowerCase();
    return haystack.includes(query.trim().toLowerCase());
  });

  return (
    <div className="mx-auto w-full max-w-5xl px-8 py-8">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-sm font-medium">Teams</h1>
          <p className="mt-1 text-xs text-muted-foreground">Shortcodes are the team key. Sub-teams nest up to five levels.</p>
        </div>
        <Button
          onClick={() => {
            setName("");
            setKey("");
            setKeyTouched(false);
            setDescription("");
            setVisibility("public");
            setParentTeamId("");
            setOpen(true);
          }}
        >
          Create team
        </Button>
      </div>
      <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter teams" className="mt-4 max-w-xs" />
      <Table className="mt-4">
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Description</TableHead>
            <TableHead>Visibility</TableHead>
            <TableHead>Members</TableHead>
            <TableHead>Issues</TableHead>
            <TableHead>Created</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map(({ team, depth }) => (
            <TableRow key={team.id}>
              <TableCell>
                <Link href={`/settings/administration/teams/${team.key}`} className="flex items-center gap-2" style={{ paddingLeft: depth * 16 }}>
                  <span className="h-2 w-2 rounded-sm" style={{ background: team.color }} />
                  <span>{team.name}</span>
                  <Badge variant="outline">{team.key}</Badge>
                </Link>
              </TableCell>
              <TableCell className="max-w-xs truncate text-xs text-muted-foreground">{team.description || "—"}</TableCell>
              <TableCell className="text-xs capitalize">{team.visibility}</TableCell>
              <TableCell className="text-xs tabular-nums">{team.memberCount}</TableCell>
              <TableCell className="text-xs tabular-nums">{team.issueCount}</TableCell>
              <TableCell className="text-xs text-muted-foreground">{new Date(team.createdAt).toLocaleDateString()}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create team</DialogTitle>
          </DialogHeader>
          <Input
            value={name}
            placeholder="Name"
            onChange={(event) => {
              setName(event.target.value);
              if (!keyTouched) setKey(suggestKey(event.target.value));
            }}
          />
          <Input
            value={key}
            placeholder="Shortcode"
            className="mt-2"
            onChange={(event) => {
              setKeyTouched(true);
              setKey(event.target.value.toUpperCase());
            }}
          />
          <Textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Description" className="mt-2" />
          <select className="mt-2 h-8 w-full rounded-md border border-border bg-card px-2 text-xs" value={visibility} onChange={(event) => setVisibility(event.target.value as typeof visibility)}>
            <option value="public">Public</option>
            <option value="restricted">Restricted</option>
            <option value="private">Private</option>
          </select>
          <select className="mt-2 h-8 w-full rounded-md border border-border bg-card px-2 text-xs" value={parentTeamId} onChange={(event) => setParentTeamId(event.target.value)}>
            <option value="">No parent</option>
            {rows.map(({ team }) => (
              <option key={team.id} value={team.id}>
                {team.name} ({team.key})
              </option>
            ))}
          </select>
          <DialogFooter>
            <Button
              disabled={pending}
              onClick={() => {
                setPending(true);
                void createTeamAction({
                  name,
                  key,
                  description,
                  visibility,
                  parentTeamId: parentTeamId || null,
                })
                  .then(() => {
                    toast("Team created");
                    setOpen(false);
                  })
                  .catch((error: unknown) => toast("Could not create the team", error instanceof Error ? error.message : "Try another shortcode."))
                  .finally(() => setPending(false));
              }}
            >
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
