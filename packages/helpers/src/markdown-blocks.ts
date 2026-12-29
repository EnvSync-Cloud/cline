export type InlineRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  link?: string;
};

export type MarkdownBlock =
  | { kind: "paragraph"; type: "text" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "quote"; inlines: InlineRun[] }
  | { kind: "list"; type: "bulleted" | "numbered" | "todo"; depth: number; checked: boolean; order: number | null; inlines: InlineRun[] }
  | { kind: "code"; language: string | null; text: string }
  | { kind: "table"; rows: string[][] }
  | { kind: "divider" };

const INLINE = /\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*\*([^*]+)\*\*\*|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*\n]+)\*|_([^_\n]+)_/g;

export function inlineRuns(source: string): InlineRun[] {
  const runs: InlineRun[] = [];
  let last = 0;
  for (const match of source.matchAll(INLINE)) {
    const index = match.index ?? 0;
    if (index > last) runs.push({ text: source.slice(last, index) });
    if (match[1] != null) runs.push({ text: match[1], link: match[2] });
    else if (match[3] != null) runs.push({ text: match[3], code: true });
    else if (match[4] != null) runs.push({ text: match[4], bold: true, italic: true });
    else if (match[5] != null || match[6] != null) runs.push({ text: match[5] ?? match[6] ?? "", bold: true });
    else runs.push({ text: match[7] ?? match[8] ?? "", italic: true });
    last = index + match[0].length;
  }
  if (last < source.length) runs.push({ text: source.slice(last) });
  return runs.filter((run) => run.text.length > 0);
}

function splitTableRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function isTableRule(cells: string[]): boolean {
  // GitHub uses three dashes. Imported notes often use `--` or `-`.
  return cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell));
}

/** A GitHub-style pipe table, or null when the text is not one. */
export function parsePipeTable(source: string): string[][] | null {
  const lines = source.replace(/\r\n/g, "\n").split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2 || !lines.every((line) => line.startsWith("|") && line.endsWith("|"))) return null;
  const rows = lines.map(splitTableRow).filter((cells) => !isTableRule(cells));
  if (rows.length === 0 || rows.some((cells) => cells.length === 0)) return null;
  return rows;
}

export function formatPipeTable(rows: string[][]): string {
  return rows.map((row) => `| ${row.join(" | ")} |`).join("\n");
}

/** A pasted or imported markdown document, not a single sentence the user typed. */
export function looksLikeImportedMarkdown(text: string): boolean {
  if (!text.includes("\n")) return false;
  return /(^|\n)(#{1,6} |[*+-] |\d+\. |> |```|\| )/m.test(text);
}

export function parseMarkdownBlocks(source: string): MarkdownBlock[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let index = 0;
  let paragraph: string[] = [];

  const flushParagraph = () => {
    const text = paragraph.join(" ").replace(/[ \t]+/g, " ").trim();
    paragraph = [];
    if (text) blocks.push({ kind: "paragraph", type: "text", inlines: inlineRuns(text) });
  };

  while (index < lines.length) {
    const line = lines[index] ?? "";
    const fence = /^```(.*)$/.exec(line.trim());
    if (fence) {
      flushParagraph();
      const language = fence[1]?.trim() || null;
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !/^```/.test((lines[index] ?? "").trim())) {
        body.push(lines[index] ?? "");
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push({ kind: "code", language, text: body.join("\n") });
      continue;
    }
    if (line.trim() === "") {
      flushParagraph();
      index += 1;
      continue;
    }
    if (/^([-*_])\1{2,}$/.test(line.trim())) {
      flushParagraph();
      blocks.push({ kind: "divider" });
      index += 1;
      continue;
    }
    if (line.trim().startsWith("|")) {
      flushParagraph();
      const raw: string[] = [];
      while (index < lines.length && (lines[index] ?? "").trim().startsWith("|")) {
        raw.push(lines[index] ?? "");
        index += 1;
      }
      const table = parsePipeTable(raw.join("\n"));
      blocks.push(table ? { kind: "table", rows: table } : { kind: "code", language: null, text: raw.join("\n") });
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading?.[1] && heading[2] != null) {
      flushParagraph();
      const level = Math.min(heading[1].length, 6);
      const type = (["h1", "h2", "h3", "h4", "h5", "h6"] as const)[level - 1] ?? "h6";
      blocks.push({ kind: "paragraph", type, inlines: inlineRuns(heading[2].trim()) });
      index += 1;
      continue;
    }
    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      flushParagraph();
      blocks.push({ kind: "paragraph", type: "quote", inlines: inlineRuns((quote[1] ?? "").trim()) });
      index += 1;
      continue;
    }
    const item = /^(\s*)([-*+]|\d+\.)\s+(?:\[([ xX])\]\s+)?(.*)$/.exec(line);
    if (item) {
      flushParagraph();
      const depth = Math.floor((item[1] ?? "").replace(/\t/g, "  ").length / 2);
      const marker = item[2] ?? "-";
      const todo = item[3];
      const body = item[4] ?? "";
      const numbered = /^\d+\.$/.test(marker);
      blocks.push({
        kind: "list",
        type: todo != null ? "todo" : numbered ? "numbered" : "bulleted",
        depth,
        checked: todo != null && todo.toLowerCase() === "x",
        order: numbered ? Number(marker.slice(0, -1)) : null,
        inlines: inlineRuns(body),
      });
      index += 1;
      continue;
    }
    paragraph.push(line.trim());
    index += 1;
  }
  flushParagraph();
  return blocks;
}
