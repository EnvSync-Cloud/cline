"use client";

import type { IssueProjectLink, ProjectItem } from "@cline/db";
import { Popover, PopoverContent, PopoverTrigger } from "@cline/ui";
import { Box } from "lucide-react";
import { useState } from "react";

export function ProjectMultiSelect({
  projects,
  links,
  onChange,
}: {
  projects: ProjectItem[];
  links: IssueProjectLink[];
  onChange: (links: { projectId: string; isPrimary: boolean }[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = new Set(links.map((link) => link.projectId));

  function emit(next: { projectId: string; isPrimary: boolean }[]) {
    onChange(next);
  }

  function toggle(projectId: string) {
    if (selected.has(projectId)) emit(links.filter((link) => link.projectId !== projectId).map((link) => ({ projectId: link.projectId, isPrimary: link.isPrimary })));
    else emit([...links.map((link) => ({ projectId: link.projectId, isPrimary: link.isPrimary })), { projectId, isPrimary: links.length === 0 }]);
  }

  function star(projectId: string) {
    emit(links.map((link) => ({ projectId: link.projectId, isPrimary: link.projectId === projectId })));
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" title="Project" className="flex min-h-7 w-full flex-col items-start justify-center gap-0.5 rounded-md px-1.5 py-1 text-left text-[13px] hover:bg-white/[0.04]">
          {links.length === 0 ? (
            <span className="flex items-center gap-2 text-muted-foreground">
              <Box className="h-3.5 w-3.5" />
              Add to project
            </span>
          ) : (
            links.map((link) => (
              <span key={link.projectId} className="flex min-w-0 max-w-full items-center gap-2">
                <Box className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{link.name}</span>
              </span>
            ))
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-1">
        <p className="px-2 py-1 text-[11px] text-muted-foreground">Star sets the primary project</p>
        {projects.length === 0 ? <p className="px-2 py-2 text-xs text-muted-foreground">No projects yet.</p> : null}
        {projects.map((project) => {
          const link = links.find((item) => item.projectId === project.id);
          return (
            <div key={project.id} className="flex items-center gap-1 rounded px-1 py-1 hover:bg-accent">
              <button type="button" className="min-w-0 flex-1 truncate px-1 text-left text-xs" onClick={() => toggle(project.id)}>
                {selected.has(project.id) ? "✓ " : ""}
                {project.name}
              </button>
              {link ? (
                <button type="button" className="px-1 text-xs" aria-label={`Make ${project.name} primary`} onClick={() => star(project.id)}>
                  {link.isPrimary ? "★" : "☆"}
                </button>
              ) : null}
            </div>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}
