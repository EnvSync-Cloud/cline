"use client";

import { Diagram } from "@/components/markdown/diagram";
import type { Doc } from "@blocksuite/store";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type BlockNode = {
  id: string;
  flavour: string;
  language?: string | null;
  text?: { toString(): string };
  children?: BlockNode[];
};

export type DiagramBlock = { id: string; source: string };

const DIAGRAM_START = /^(?:flowchart|graph|sequenceDiagram|erDiagram|classDiagram|stateDiagram(?:-v2)?|gantt|pie|mindmap|gitGraph|journey|quadrantChart|timeline|sankey-beta|xychart-beta|block-beta)\b/;

function walk(node: BlockNode | null | undefined, visit: (node: BlockNode) => void) {
  if (!node) return;
  visit(node);
  node.children?.forEach((child) => walk(child, visit));
}

export function isDiagramSource(language: string | null | undefined, source: string): boolean {
  const lang = (language ?? "").toLowerCase();
  if (lang === "mermaid" || lang === "uml" || lang.includes("mermaid")) return source.trim().length > 0;
  return DIAGRAM_START.test(source.trim());
}

export function readDiagrams(doc: Doc): DiagramBlock[] {
  const found: DiagramBlock[] = [];
  walk(doc.root as unknown as BlockNode, (node) => {
    if (node.flavour !== "affine:code") return;
    const source = node.text?.toString() ?? "";
    if (!isDiagramSource(node.language, source)) return;
    found.push({ id: node.id, source });
  });
  return found;
}

export function MermaidPreviews({ root, diagrams }: { root: HTMLElement; diagrams: DiagramBlock[] }) {
  const [hosts, setHosts] = useState<{ id: string; source: string; host: HTMLElement }[]>([]);

  useEffect(() => {
    let frame = 0;
    const place = () => {
      const seen = new Set<string>();
      const next: { id: string; source: string; host: HTMLElement }[] = [];
      for (const diagram of diagrams) {
        const block = root.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(diagram.id)}"]`);
        if (!block) continue;
        seen.add(diagram.id);
        let host = block.parentElement?.querySelector<HTMLElement>(`:scope > [data-cline-diagram="${CSS.escape(diagram.id)}"]`) ?? null;
        if (!host) {
          host = document.createElement("div");
          host.dataset.clineDiagram = diagram.id;
          host.className = "my-3";
          block.before(host);
        }
        next.push({ id: diagram.id, source: diagram.source, host });
      }
      root.querySelectorAll<HTMLElement>("[data-cline-diagram]").forEach((element) => {
        if (!seen.has(element.dataset.clineDiagram ?? "")) element.remove();
      });
      setHosts((current) => {
        if (current.length === next.length && current.every((item, index) => item.id === next[index]?.id && item.source === next[index]?.source && item.host === next[index]?.host)) return current;
        return next;
      });
    };
    place();
    const observer = new MutationObserver(() => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(place);
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
      root.querySelectorAll("[data-cline-diagram]").forEach((element) => element.remove());
    };
  }, [diagrams, root]);

  return hosts.map((item) => createPortal(<Diagram key={item.id} source={item.source} />, item.host));
}
