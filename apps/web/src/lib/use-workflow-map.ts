"use client";

import { loadWorkflowIndexAction } from "@/lib/actions/view-preferences";
import { useEffect, useMemo, useState } from "react";
import { buildWorkflowMap, type WorkflowLike, type WorkflowMap } from "./canonical-status";

let cache: Promise<WorkflowLike[]> | null = null;

/** Lazily loads every workflow (ids, names, categories) once per page session for canonical status mapping. */
export function useWorkflowMap(seed?: (WorkflowLike | null | undefined)[]): WorkflowMap {
  const [workflows, setWorkflows] = useState<WorkflowLike[] | null>(null);
  useEffect(() => {
    let alive = true;
    cache ??= loadWorkflowIndexAction().catch(() => {
      cache = null;
      return [];
    });
    void cache.then((list) => {
      if (alive) setWorkflows(list);
    });
    return () => {
      alive = false;
    };
  }, []);
  return useMemo(() => buildWorkflowMap([...(seed ?? []), ...(workflows ?? [])]), [seed, workflows]);
}
