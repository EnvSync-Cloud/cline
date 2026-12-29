import { inlineRuns, parseMarkdownBlocks, type InlineRun, type MarkdownBlock } from "./markdown-blocks.js";

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function safeHref(value: string): string | null {
  const href = value.trim();
  if (href.startsWith("/") && !href.startsWith("//")) return href;
  if (/^https?:\/\//i.test(href)) return href;
  if (/^mailto:/i.test(href)) return href;
  return null;
}

function renderRuns(runs: InlineRun[]): string {
  if (runs.length === 0) return "";
  return runs
    .map((run) => {
      let body = escapeHtml(run.text);
      if (run.code) body = `<code>${body}</code>`;
      if (run.bold && run.italic) body = `<strong><em>${body}</em></strong>`;
      else if (run.bold) body = `<strong>${body}</strong>`;
      else if (run.italic) body = `<em>${body}</em>`;
      if (!run.link) return body;
      const href = safeHref(run.link);
      if (!href) return body;
      return `<a href="${escapeHtml(href)}">${body}</a>`;
    })
    .join("");
}

function renderTable(rows: string[][]): string {
  if (rows.length === 0) return "";
  const [head, ...body] = rows;
  const width = Math.max(head?.length ?? 0, ...body.map((row) => row.length));
  const cells = (row: string[] | undefined, cell: "th" | "td") =>
    Array.from({ length: width }, (_, index) => `<${cell}>${renderRuns(inlineRuns(row?.[index] ?? ""))}</${cell}>`).join("");
  const headHtml = head ? `<thead><tr>${cells(head, "th")}</tr></thead>` : "";
  const bodyHtml = body.map((row) => `<tr>${cells(row, "td")}</tr>`).join("");
  return `<div class="cline-md-table"><table>${headHtml}<tbody>${bodyHtml}</tbody></table></div>`;
}

function renderLeaf(block: MarkdownBlock): string {
  if (block.kind === "divider") return `<hr />`;
  if (block.kind === "code") {
    const lang = block.language ? ` class="language-${escapeHtml(block.language)}"` : "";
    return `<pre><code${lang}>${escapeHtml(block.text)}</code></pre>`;
  }
  if (block.kind === "table") return renderTable(block.rows);
  if (block.kind === "paragraph") {
    const body = renderRuns(block.inlines);
    if (block.type === "quote") return `<blockquote><p>${body}</p></blockquote>`;
    if (block.type === "text") return `<p>${body}</p>`;
    return `<${block.type}>${body}</${block.type}>`;
  }
  return "";
}

function renderList(blocks: readonly MarkdownBlock[], start: number, depth: number): { html: string; index: number } {
  const first = blocks[start];
  if (!first || first.kind !== "list" || first.depth !== depth) return { html: "", index: start };
  const type = first.type === "numbered" ? "ol" : "ul";
  let html = `<${type}>`;
  let index = start;
  while (index < blocks.length) {
    const block = blocks[index];
    if (!block || block.kind !== "list" || block.depth < depth) break;
    if (block.depth > depth) {
      const nested = renderList(blocks, index, block.depth);
      html += nested.html;
      index = nested.index;
      continue;
    }
    const marker = block.type === "numbered" ? "ol" : "ul";
    if (marker !== type) break;
    index += 1;
    let nested = "";
    const child = blocks[index];
    if (child?.kind === "list" && child.depth > depth) {
      const inner = renderList(blocks, index, child.depth);
      nested = inner.html;
      index = inner.index;
    }
    const box = block.type === "todo" ? `<input type="checkbox" disabled${block.checked ? " checked" : ""} /> ` : "";
    html += `<li>${box}${renderRuns(block.inlines)}${nested}</li>`;
  }
  html += `</${type}>`;
  return { html, index };
}

/** Formatted HTML for the first paint. Markdown source characters are escaped, not shown. */
export function renderBlocksHtml(blocks: readonly MarkdownBlock[]): string {
  let html = "";
  let index = 0;
  while (index < blocks.length) {
    const block = blocks[index];
    if (!block) break;
    if (block.kind === "list") {
      const list = renderList(blocks, index, block.depth);
      html += list.html;
      index = list.index;
      continue;
    }
    html += renderLeaf(block);
    index += 1;
  }
  return html;
}

export function renderMarkdownHtml(source: string): string {
  return renderBlocksHtml(parseMarkdownBlocks(source));
}

/** Prefer structured blocks. A note that is still raw Markdown is parsed before paint. */
export function renderDocumentHtml(blocks: readonly MarkdownBlock[] | null, plainText: string): string {
  const source = plainText.replace(/\u0000/g, "");
  if (!blocks || blocks.length === 0) return renderMarkdownHtml(source);
  if (isRawMarkdownDump(blocks)) {
    const raw = blocks
      .map((block) => (block.kind === "paragraph" ? block.inlines.map((run) => run.text).join("") : ""))
      .join("\n");
    return renderMarkdownHtml(raw.trim() ? raw : source);
  }
  return renderBlocksHtml(blocks);
}

function isRawMarkdownDump(blocks: readonly MarkdownBlock[]): boolean {
  if (!blocks.every((block) => block.kind === "paragraph" && block.type === "text" && block.inlines.every((run) => !run.bold && !run.italic && !run.code && !run.link))) {
    return false;
  }
  const raw = blocks.map((block) => (block.kind === "paragraph" ? block.inlines.map((run) => run.text).join("") : "")).join("\n");
  return parseMarkdownBlocks(raw).some(
    (block) => block.kind !== "paragraph" || block.type !== "text" || block.inlines.some((run) => run.bold || run.italic || run.code || run.link),
  );
}
