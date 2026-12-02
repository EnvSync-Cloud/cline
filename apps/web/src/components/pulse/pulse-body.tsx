"use client";

import { Dialog, DialogContent, DialogTitle, cn } from "@cline/ui";
import { Copy, Expand, FileText } from "lucide-react";
import { useState, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

export type PulseImage = { alt: string; url: string };
export type PulseFile = { name: string; url: string; size: string | null };
export type PulseChange = { label: string; value: string };

export type ParsedPulseBody = {
  text: string;
  images: PulseImage[];
  files: PulseFile[];
  changes: PulseChange[];
};

const IMAGE_RE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const FILE_LINK_RE = /\[([^\]]+\.(?:pdf|docx?|xlsx?|pptx?|csv|zip|txt|json|md|png|jpe?g|gif|webp))\]\(([^)\s]+)\)(?:\s*\(([^)]+)\))?/gi;
const CHANGE_RE = /^(?:[-*]\s*)?(Target date|Start date|Status|Health|Priority)\s+set to\s+(.+)\s*$/gim;
const FILE_EXT = /\.(pdf|docx?|xlsx?|pptx?|csv|zip|txt|json)$/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif)$/i;

export function parsePulseBody(markdown: string): ParsedPulseBody {
  const images: PulseImage[] = [];
  const files: PulseFile[] = [];
  const changes: PulseChange[] = [];
  const seen = new Set<string>();

  let text = markdown.replace(IMAGE_RE, (_match, alt: string, url: string) => {
    const key = `img:${url}`;
    if (!seen.has(key)) {
      seen.add(key);
      images.push({ alt: String(alt || "").trim(), url });
    }
    return "";
  });

  text = text.replace(FILE_LINK_RE, (match, name: string, url: string, size?: string) => {
    if (IMAGE_EXT.test(name) || IMAGE_EXT.test(url)) {
      const key = `img:${url}`;
      if (!seen.has(key)) {
        seen.add(key);
        images.push({ alt: String(name).trim(), url });
      }
      return "";
    }
    if (!FILE_EXT.test(name) && !FILE_EXT.test(url)) return match;
    const key = `file:${url}`;
    if (!seen.has(key)) {
      seen.add(key);
      files.push({ name: String(name).trim(), url, size: formatSize(size) });
    }
    return "";
  });

  text = text.replace(CHANGE_RE, (_match, label: string, value: string) => {
    changes.push({ label, value: value.trim() });
    return "";
  });

  return { text: text.replace(/\n{3,}/g, "\n\n").trim(), images, files, changes };
}

function formatSize(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const unit = /^(\d+(?:\.\d+)?)\s*(B|KB|MB|GB)$/i.exec(trimmed);
  if (unit) return `${unit[1]} ${unit[2].toUpperCase()}`;
  const bytes = Number(trimmed);
  if (!Number.isFinite(bytes) || bytes < 0) return trimmed || null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(2)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function mentionize(children: ReactNode): ReactNode {
  if (typeof children === "string") {
    const parts = children.split(/(@[A-Za-z0-9._-]+)/g);
    if (parts.length === 1) return children;
    return parts.map((part, index) =>
      part.startsWith("@") ? (
        <span key={index} className="font-medium text-[#e6e7ec]">
          {part}
        </span>
      ) : (
        part
      ),
    );
  }
  if (Array.isArray(children)) return children.map((child, index) => <span key={index}>{mentionize(child)}</span>);
  return children;
}

const markdownComponents: Components = {
  p: ({ children, ...props }) => (
    <p className="my-2 leading-[1.65] first:mt-0 last:mb-0" {...props}>
      {mentionize(children)}
    </p>
  ),
  ul: (props) => <ul className="my-2 list-disc space-y-1 pl-5" {...props} />,
  ol: (props) => <ol className="my-2 list-decimal space-y-1 pl-5" {...props} />,
  li: ({ children, ...props }) => (
    <li className="leading-[1.65] marker:text-[#7d7e88]" {...props}>
      {mentionize(children)}
    </li>
  ),
  strong: ({ children, ...props }) => (
    <strong className="font-medium text-[#e6e7ec]" {...props}>
      {mentionize(children)}
    </strong>
  ),
  a: ({ href, children, ...props }) => (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-[#8b94e0] hover:underline" {...props}>
      {mentionize(children)}
    </a>
  ),
  blockquote: ({ children, ...props }) => (
    <blockquote className="my-2 border-l-2 border-[#2a2b32] pl-3 text-[#9a9ba3]" {...props}>
      {mentionize(children)}
    </blockquote>
  ),
  code: ({ className, children, ...props }) => (
    <code className={cn(/language-/.test(className ?? "") ? "font-mono text-[12px]" : "rounded bg-white/[0.06] px-1 py-0.5 font-mono text-[0.85em]", className)} {...props}>
      {children}
    </code>
  ),
  pre: ({ children }) => <pre className="my-2 overflow-x-auto rounded-md border border-[#23242a] bg-black/30 p-3 text-[12px] leading-relaxed">{children}</pre>,
  h1: ({ children, ...props }) => <h3 className="mb-1.5 mt-3 text-[14px] font-semibold text-[#f1f2f6] first:mt-0" {...props}>{mentionize(children)}</h3>,
  h2: ({ children, ...props }) => <h3 className="mb-1.5 mt-3 text-[14px] font-semibold text-[#f1f2f6] first:mt-0" {...props}>{mentionize(children)}</h3>,
  h3: ({ children, ...props }) => <h4 className="mb-1 mt-3 text-[13px] font-medium text-[#f1f2f6] first:mt-0" {...props}>{mentionize(children)}</h4>,
  img: () => null,
  hr: () => <hr className="my-3 border-[#1f2127]" />,
};

export function PulseBody({ markdown }: { markdown: string }) {
  const parsed = parsePulseBody(markdown);
  return (
    <div className="mt-3">
      {parsed.text ? (
        <div className="break-words text-[13.5px] text-[#d2d3da]">
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
            {parsed.text}
          </ReactMarkdown>
        </div>
      ) : null}
      {parsed.images.length > 0 ? (
        <div className="mt-3 flex flex-col gap-2.5">
          {parsed.images.map((image) => (
            <PulseImageCard key={image.url} image={image} />
          ))}
        </div>
      ) : null}
      {parsed.files.length > 0 ? (
        <div className="mt-3 flex flex-col gap-2">
          {parsed.files.map((file) => (
            <a
              key={file.url}
              href={file.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="flex w-full items-center gap-3 rounded-lg border border-[#23242a] bg-[#16171b] px-3.5 py-2.5 transition-colors hover:bg-[#1a1b1f]"
            >
              <FileText className="h-4 w-4 shrink-0 text-[#8a8b94]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-[#e6e7ec]">{file.name}</span>
                {file.size ? <span className="block text-[12px] text-[#7d7e88]">{file.size}</span> : null}
              </span>
            </a>
          ))}
        </div>
      ) : null}
      {parsed.changes.length > 0 ? (
        <ul className="mt-3 space-y-1 border-l-2 border-[#2a2b32] pl-3 text-[13px]">
          {parsed.changes.map((change, index) => (
            <li key={`${change.label}:${change.value}:${index}`} className="flex flex-wrap gap-x-3 text-[#8a8b94]">
              <span className="min-w-[5.5rem] text-[#7d7e88]">{change.label}</span>
              <span>
                set to <span className="text-[#d2d3da]">{change.value}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function PulseImageCard({ image }: { image: PulseImage }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="group relative overflow-hidden rounded-lg border border-[#23242a] bg-[#121317]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image.url} alt={image.alt || ""} className="max-h-[420px] w-full object-cover" />
      <div className="absolute right-2 top-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
        <button
          type="button"
          aria-label="Copy image address"
          onClick={() => void navigator.clipboard.writeText(image.url)}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#2b2c31] bg-[#1c1d21]/90 text-[#d2d3da] backdrop-blur hover:bg-[#26272c]"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          aria-label="Expand image"
          onClick={() => setOpen(true)}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-[#2b2c31] bg-[#1c1d21]/90 text-[#d2d3da] backdrop-blur hover:bg-[#26272c]"
        >
          <Expand className="h-3.5 w-3.5" />
        </button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-[880px] overflow-hidden rounded-xl border border-[#23242a] bg-[#121317] p-0">
          <DialogTitle className="sr-only">{image.alt || "Image"}</DialogTitle>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image.url} alt={image.alt || ""} className="max-h-[85vh] w-full object-contain" />
        </DialogContent>
      </Dialog>
    </div>
  );
}
