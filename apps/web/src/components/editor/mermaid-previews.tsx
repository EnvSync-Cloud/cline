"use client";

import { Diagram } from "@/components/markdown/diagram";
import { inlineRuns, parsePipeTable } from "./markdown-blocks";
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
export type TableBlock = { id: string; rows: string[][] };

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
    if ((node.language ?? "").toLowerCase() === "md-table") return;
    if (!isDiagramSource(node.language, source)) return;
    found.push({ id: node.id, source });
  });
  return found;
}

export function readTables(doc: Doc): TableBlock[] {
  const found: TableBlock[] = [];
  walk(doc.root as unknown as BlockNode, (node) => {
    if (node.flavour !== "affine:code") return;
    const source = node.text?.toString() ?? "";
    const language = (node.language ?? "").toLowerCase();
    if (language !== "md-table" && isDiagramSource(node.language, source)) return;
    const rows = parsePipeTable(source);
    if (!rows) return;
    found.push({ id: node.id, rows });
  });
  return found;
}

function TableCell({ text, header = false }: { text: string; header?: boolean }) {
  const runs = inlineRuns(text);
  const content =
    runs.length === 0
      ? text
      : runs.map((run, index) => {
          const body = run.code ? <code className="rounded bg-white/[0.06] px-1 py-0.5 text-[0.92em]">{run.text}</code> : run.text;
          const marked = run.bold ? <strong className="font-semibold text-foreground">{body}</strong> : body;
          if (!run.link) return <span key={index}>{marked}</span>;
          return (
            <a key={index} href={run.link} className="text-[#8b96f0] underline decoration-[#8b96f0]/40 underline-offset-2">
              {marked}
            </a>
          );
        });
  return header ? (
    <th className="border-b border-white/[0.08] px-3 py-2 text-left font-medium text-foreground">{content}</th>
  ) : (
    <td className="border-b border-white/[0.06] px-3 py-2 align-top text-foreground/90">{content}</td>
  );
}

function HtmlTable({ rows }: { rows: string[][] }) {
  const [head, ...body] = rows;
  const width = Math.max(head?.length ?? 0, ...body.map((row) => row.length));
  return (
    <div className="max-w-full overflow-x-auto rounded-lg border border-white/[0.08]">
      <table className="w-full min-w-[28rem] border-collapse text-left text-[14px] leading-6">
        {head ? (
          <thead>
            <tr>
              {Array.from({ length: width }, (_, index) => (
                <TableCell key={index} text={head[index] ?? ""} header />
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {body.map((row, rowIndex) => (
            <tr key={rowIndex} className="last:[&_td]:border-b-0">
              {Array.from({ length: width }, (_, index) => (
                <TableCell key={index} text={row[index] ?? ""} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ModeSwitch({ mode, previewLabel, onChange }: { mode: "render" | "code"; previewLabel: string; onChange: (mode: "render" | "code") => void }) {
  return (
    <div className="mb-2 flex justify-end">
      <div className="inline-flex rounded-full border border-white/[0.08] p-0.5 text-[12px]">
        {(["render", "code"] as const).map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={mode === item}
            onClick={() => onChange(item)}
            className={mode === item ? "rounded-full bg-white/[0.08] px-2 py-0.5 text-foreground" : "rounded-full px-2 py-0.5 text-muted-foreground hover:text-foreground"}
          >
            {item === "render" ? previewLabel : "Code"}
          </button>
        ))}
      </div>
    </div>
  );
}

type Host = { id: string; kind: "diagram" | "table"; source: string; rows: string[][]; block: HTMLElement; host: HTMLElement };

function placeHost(root: HTMLElement, id: string, block: HTMLElement): HTMLElement {
  let host = block.parentElement?.querySelector<HTMLElement>(`:scope > [data-cline-surface="${CSS.escape(id)}"]`) ?? null;
  if (!host) {
    host = document.createElement("div");
    host.dataset.clineSurface = id;
    host.className = "my-3 max-w-full";
    block.before(host);
  }
  return host;
}

export function RichBlockPreviews({ root, diagrams, tables }: { root: HTMLElement; diagrams: DiagramBlock[]; tables: TableBlock[] }) {
  const [hosts, setHosts] = useState<Host[]>([]);

  useEffect(() => {
    let frame = 0;
    const place = () => {
      const seen = new Set<string>();
      const next: Host[] = [];
      for (const diagram of diagrams) {
        const block = root.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(diagram.id)}"]`);
        if (!block) continue;
        seen.add(diagram.id);
        next.push({ id: diagram.id, kind: "diagram", source: diagram.source, rows: [], block, host: placeHost(root, diagram.id, block) });
      }
      for (const table of tables) {
        if (seen.has(table.id)) continue;
        const block = root.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(table.id)}"]`);
        if (!block) continue;
        seen.add(table.id);
        next.push({ id: table.id, kind: "table", source: "", rows: table.rows, block, host: placeHost(root, table.id, block) });
      }
      root.querySelectorAll<HTMLElement>("[data-cline-surface]").forEach((element) => {
        if (!seen.has(element.dataset.clineSurface ?? "")) element.remove();
      });
      setHosts((current) => {
        if (
          current.length === next.length &&
          current.every((item, index) => item.id === next[index]?.id && item.kind === next[index]?.kind && item.host === next[index]?.host && item.source === next[index]?.source && item.rows === next[index]?.rows)
        ) {
          return current;
        }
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
      root.querySelectorAll("[data-cline-surface]").forEach((element) => element.remove());
      root.querySelectorAll<HTMLElement>("[data-cline-hidden-block]").forEach((element) => {
        element.style.display = "";
        delete element.dataset.clineHiddenBlock;
      });
    };
  }, [diagrams, tables, root]);

  return hosts.map((item) => createPortal(<Surface key={item.id} item={item} />, item.host));
}

function Surface({ item }: { item: Host }) {
  const [mode, setMode] = useState<"render" | "code">("render");
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [item.source, item.id]);
  const showRender = mode === "render" && !failed;

  useEffect(() => {
    item.block.dataset.clineHiddenBlock = "1";
    item.block.style.display = showRender ? "none" : "";
    return () => {
      item.block.style.display = "";
    };
  }, [item.block, showRender]);

  return (
    <div>
      <ModeSwitch mode={failed ? "code" : mode} previewLabel={item.kind === "table" ? "Table" : "Diagram"} onChange={setMode} />
      {showRender && item.kind === "diagram" ? <Diagram source={item.source} onStatus={(status) => setFailed(status === "error")} /> : null}
      {showRender && item.kind === "table" ? <HtmlTable rows={item.rows} /> : null}
      {mode === "render" && failed ? <p className="mb-2 text-xs text-muted-foreground">The diagram did not render. The source stays editable below.</p> : null}
    </div>
  );
}
