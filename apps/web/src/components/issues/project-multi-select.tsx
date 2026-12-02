"use client";

import type { IssueProjectLink, ProjectItem } from "@cline/db";
import { Tooltip, TooltipContent, TooltipTrigger, cn } from "@cline/ui";
import { Box, Star } from "lucide-react";
import { RailPicker } from "./rail-picker";

export function ProjectMultiSelect({
  projects,
  links,
  onChange,
}: {
  projects: ProjectItem[];
  links: IssueProjectLink[];
  onChange: (links: { projectId: string; isPrimary: boolean }[]) => void;
}) {
  const plain = links.map((link) => ({ projectId: link.projectId, isPrimary: link.isPrimary }));

  function toggle(projectId: string) {
    if (links.some((link) => link.projectId === projectId)) {
      const rest = plain.filter((link) => link.projectId !== projectId);
      if (rest.length > 0 && !rest.some((link) => link.isPrimary)) rest[0] = { ...rest[0]!, isPrimary: true };
      onChange(rest);
    } else {
      onChange([...plain, { projectId, isPrimary: links.length === 0 }]);
    }
  }

  function star(projectId: string) {
    onChange(plain.map((link) => ({ projectId: link.projectId, isPrimary: link.projectId === projectId })));
  }

  return (
    <RailPicker
      trigger={
        <button type="button" title="Project" className="flex min-h-7 w-full flex-col items-start justify-center gap-0.5 rounded-md px-1.5 py-1 text-left text-[13px] transition-colors hover:bg-white/[0.04] data-[state=open]:bg-white/[0.06]">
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
      }
      placeholder="Set project..."
      shortcut="⇧P"
      action="project"
      empty={projects.length === 0 ? "No projects yet" : "No results"}
      multi
      selected={links.map((link) => link.projectId)}
      onSelect={toggle}
      options={projects.map((project) => {
        const link = links.find((item) => item.projectId === project.id);
        return {
          id: project.id,
          label: project.name,
          icon: <Box className="h-3.5 w-3.5" />,
          trailing: link ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  role="button"
                  tabIndex={-1}
                  aria-label={link.isPrimary ? "Primary project" : "Set as primary project"}
                  onClick={(event) => {
                    event.stopPropagation();
                    star(project.id);
                  }}
                  className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded transition-opacity hover:bg-white/[0.08]", link.isPrimary ? "text-amber-300" : "text-muted-foreground opacity-0 group-hover:opacity-100 group-aria-selected:opacity-100")}
                >
                  <Star className={cn("h-3.5 w-3.5", link.isPrimary && "fill-current")} />
                </span>
              </TooltipTrigger>
              <TooltipContent side="left">{link.isPrimary ? "Primary project" : "Set as primary project"}</TooltipContent>
            </Tooltip>
          ) : undefined,
        };
      })}
    />
  );
}
