import { asArray, asRecord, textOf } from "@cline/helpers";

function marks(text: string, markList: unknown): string {
  let out = text;
  for (const mark of asArray(markList)) {
    const row = asRecord(mark);
    const type = textOf(row?.type);
    if (type === "strong") out = `**${out}**`;
    else if (type === "em") out = `*${out}*`;
    else if (type === "code") out = `\`${out}\``;
    else if (type === "strike") out = `~~${out}~~`;
    else if (type === "link") {
      const href = textOf(asRecord(row?.attrs)?.href);
      if (href) out = `[${out}](${href})`;
    }
  }
  return out;
}

function inline(node: unknown): string {
  const row = asRecord(node);
  if (!row) return "";
  const type = textOf(row.type);
  if (type === "text") return marks(textOf(row.text), row.marks);
  if (type === "hardBreak") return "\n";
  if (type === "mention") {
    const attrs = asRecord(row.attrs);
    return `@${textOf(attrs?.text || attrs?.displayName || attrs?.id)}`;
  }
  if (type === "inlineCard" || type === "media") {
    const attrs = asRecord(row.attrs);
    const url = textOf(attrs?.url || attrs?.href);
    return url ? `[${textOf(attrs?.alt) || "link"}](${url})` : "";
  }
  return asArray(row.content).map((child) => inline(child)).join("");
}

function block(node: unknown): string {
  const row = asRecord(node);
  if (!row) return "";
  const type = textOf(row.type);
  const content = asArray(row.content);
  if (type === "doc") return content.map((child) => block(child)).filter(Boolean).join("\n\n");
  if (type === "paragraph") return content.map((child) => inline(child)).join("");
  if (type === "heading") {
    const level = Number(asRecord(row.attrs)?.level ?? 1);
    const marksCount = Math.min(6, Math.max(1, Number.isFinite(level) ? level : 1));
    return `${"#".repeat(marksCount)} ${content.map((child) => inline(child)).join("")}`;
  }
  if (type === "blockquote") return content.map((child) => block(child).split("\n").map((line) => `> ${line}`).join("\n")).join("\n");
  if (type === "codeBlock") return `\`\`\`\n${content.map((child) => inline(child)).join("")}\n\`\`\``;
  if (type === "bulletList") return content.map((child) => listItem(child, "-")).join("\n");
  if (type === "orderedList") return content.map((child, index) => listItem(child, `${index + 1}.`)).join("\n");
  if (type === "panel" || type === "table") return content.map((child) => block(child)).filter(Boolean).join("\n");
  if (type === "tableRow") return `| ${content.map((child) => block(child).replace(/\n/g, " ")).join(" | ")} |`;
  if (type === "tableCell" || type === "tableHeader") return content.map((child) => block(child)).join(" ");
  if (type === "mediaSingle" || type === "mediaGroup") return content.map((child) => inline(child) || block(child)).filter(Boolean).join("\n");
  return content.map((child) => block(child)).filter(Boolean).join("\n\n");
}

function listItem(node: unknown, marker: string): string {
  const row = asRecord(node);
  const parts = asArray(row?.content).map((child) => block(child)).filter((part) => part.length > 0);
  const [first, ...rest] = parts;
  const body = [first ?? "", ...rest.map((part) => part.split("\n").map((line) => `  ${line}`).join("\n"))].filter(Boolean).join("\n");
  return `${marker} ${body}`;
}

/** Jira ADF JSON (object or string) to markdown. Plain markdown is returned unchanged. */
export function adfToMarkdown(value: unknown): string {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        return adfToMarkdown(JSON.parse(trimmed));
      } catch {
        return value;
      }
    }
    return value;
  }
  if (value == null) return "";
  return block(value).trim();
}
