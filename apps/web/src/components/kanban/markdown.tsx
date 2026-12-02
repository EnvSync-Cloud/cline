"use client";

import { cn } from "@cline/ui";
import type { ComponentProps } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

const components: Components = {
  h1: (props) => <h1 className="mb-2 mt-4 text-lg font-semibold tracking-tight first:mt-0" {...props} />,
  h2: (props) => <h2 className="mb-2 mt-4 text-base font-semibold tracking-tight first:mt-0" {...props} />,
  h3: (props) => <h3 className="mb-1.5 mt-3 text-sm font-semibold first:mt-0" {...props} />,
  h4: (props) => <h4 className="mb-1.5 mt-3 text-sm font-medium first:mt-0" {...props} />,
  p: (props) => <p className="my-2 leading-relaxed first:mt-0 last:mb-0" {...props} />,
  ul: (props) => <ul className="my-2 list-disc space-y-1 pl-5" {...props} />,
  ol: (props) => <ol className="my-2 list-decimal space-y-1 pl-5" {...props} />,
  li: (props) => <li className="leading-relaxed marker:text-muted-foreground" {...props} />,
  a: ({ href, ...props }) => (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-2 hover:opacity-80" {...props} />
  ),
  blockquote: (props) => <blockquote className="my-2 border-l-2 border-border pl-3 text-muted-foreground" {...props} />,
  hr: () => <hr className="my-3 border-border" />,
  pre: (props) => <pre className="my-2 overflow-x-auto rounded-md border border-border bg-black/30 p-3 text-xs leading-relaxed" {...props} />,
  code: ({ className, children, ...props }: ComponentProps<"code">) => {
    const block = /language-/.test(className ?? "");
    return (
      <code className={cn(block ? "font-mono text-xs" : "rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]", className)} {...props}>
        {children}
      </code>
    );
  },
  table: (props) => (
    <div className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-xs" {...props} />
    </div>
  ),
  th: (props) => <th className="border border-border bg-muted/50 px-2 py-1 text-left font-medium" {...props} />,
  td: (props) => <td className="border border-border px-2 py-1" {...props} />,
  input: (props) => <input {...props} disabled className="mr-1.5 align-middle" />,
  img: ({ alt, src }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={alt ?? ""} src={typeof src === "string" ? src : undefined} className="my-2 max-h-80 rounded-md border border-border" />
  ),
};

export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("break-words text-sm text-foreground", className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
