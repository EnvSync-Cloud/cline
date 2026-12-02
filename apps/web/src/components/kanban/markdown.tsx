"use client";

import { Diagram } from "@/components/markdown/diagram";
import { usePreferences } from "@/components/providers/preferences-provider";
import { convertEmoticons } from "@cline/helpers/emoticons";
import { MentionText } from "@/components/mentions/mention-text";
import { cn } from "@cline/ui";
import { cloneElement, isValidElement, type ComponentProps, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

function withEmoji(children: ReactNode): ReactNode {
  if (typeof children === "string") return <MentionText text={children} />;
  if (Array.isArray(children)) return children.map((child, index) => <span key={index}>{withEmoji(child)}</span>);
  if (isValidElement<{ children?: ReactNode }>(children) && children.props.children !== undefined) {
    return cloneElement(children, undefined, withEmoji(children.props.children));
  }
  return children;
}

function loomEmbedFromHref(href: string | undefined): string | null {
  if (!href) return null;
  try {
    const parsed = new URL(href);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== "www.loom.com" && host !== "loom.com") return null;
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts[0] !== "share") return null;
    const id = parts[1] ?? "";
    if (!/^[A-Za-z0-9]{8,64}$/.test(id)) return null;
    return `https://www.loom.com/embed/${id}`;
  } catch {
    return null;
  }
}

const components: Components = {
  h1: ({ children, ...props }) => <h1 className="mb-2 mt-4 text-lg font-semibold tracking-tight first:mt-0" {...props}>{withEmoji(children)}</h1>,
  h2: ({ children, ...props }) => <h2 className="mb-2 mt-4 text-base font-semibold tracking-tight first:mt-0" {...props}>{withEmoji(children)}</h2>,
  h3: ({ children, ...props }) => <h3 className="mb-1.5 mt-3 text-sm font-semibold first:mt-0" {...props}>{withEmoji(children)}</h3>,
  h4: ({ children, ...props }) => <h4 className="mb-1.5 mt-3 text-sm font-medium first:mt-0" {...props}>{withEmoji(children)}</h4>,
  p: ({ children, ...props }) => <p className="my-2 leading-relaxed first:mt-0 last:mb-0" {...props}>{withEmoji(children)}</p>,
  ul: (props) => <ul className="my-2 list-disc space-y-1 pl-5" {...props} />,
  ol: (props) => <ol className="my-2 list-decimal space-y-1 pl-5" {...props} />,
  li: ({ children, ...props }) => <li className="leading-relaxed marker:text-muted-foreground" {...props}>{withEmoji(children)}</li>,
  a: ({ href, children, ...props }) => {
    const loom = loomEmbedFromHref(href);
    if (loom) {
      return (
        <span className="my-2 block">
          <iframe title="Loom" src={loom} className="aspect-video w-full max-w-xl rounded-md border border-border" allow="fullscreen" allowFullScreen />
        </span>
      );
    }
    return (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline underline-offset-2 hover:opacity-80" {...props}>
        {withEmoji(children)}
      </a>
    );
  },
  blockquote: ({ children, ...props }) => <blockquote className="my-2 border-l-2 border-border pl-3 text-muted-foreground" {...props}>{withEmoji(children)}</blockquote>,
  hr: () => <hr className="my-3 border-border" />,
  pre: ({ children }) => {
    const only = Array.isArray(children) ? children[0] : children;
    if (isValidElement(only) && only.props && typeof only.props === "object" && "data-diagram" in only.props) return <>{children}</>;
    return <pre className="my-2 overflow-x-auto rounded-md border border-border bg-black/30 p-3 text-xs leading-relaxed">{children}</pre>;
  },
  code: ({ className, children, ...props }: ComponentProps<"code">) => {
    const lang = /language-([\w-]+)/.exec(className ?? "")?.[1];
    const text = String(children).replace(/\n$/, "");
    if (lang === "mermaid" || lang === "uml") {
      return <div data-diagram=""><Diagram source={text} /></div>;
    }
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
  const { preferences } = usePreferences();
  const source = preferences.convertEmoticons ? convertEmoticons(children) : children;
  return (
    <div className={cn("break-words text-sm text-foreground", className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {source}
      </ReactMarkdown>
    </div>
  );
}
