"use client";

import { TWEMOJI_ASSET_BASE } from "@cline/config";
import twemoji from "@twemoji/api";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { cn } from "../cn";

export type EmojiCustom = {
  shortcode: string;
  src: string;
  animated?: boolean;
};

const EmojiContext = createContext<{ custom: Record<string, EmojiCustom>; animated: boolean }>({
  custom: {},
  animated: true,
});

export function EmojiProvider({
  custom = [],
  animated = true,
  children,
}: {
  custom?: EmojiCustom[];
  animated?: boolean;
  children: ReactNode;
}) {
  const map = Object.fromEntries(custom.map((emoji) => [emoji.shortcode, emoji]));
  return <EmojiContext.Provider value={{ custom: map, animated }}>{children}</EmojiContext.Provider>;
}

export function twemojiUrl(emoji: string): string {
  const parsed = twemoji.parse(emoji, {
    base: TWEMOJI_ASSET_BASE,
    folder: "svg",
    ext: ".svg",
    className: "emoji",
  });
  const match = /src="([^"]+)"/.exec(parsed);
  if (match?.[1]) return match[1];
  const code = twemoji.convert.toCodePoint(emoji).replace(/(?:^|- )fe0f(?=-|$)/g, "").replace(/^-|-$/g, "");
  return `${TWEMOJI_ASSET_BASE}svg/${code}.svg`;
}

const TOKEN = /(\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*)|(:[a-z0-9_]+:)/gu;

function StillImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const [frame, setFrame] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled) return;
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth || 64;
      canvas.height = image.naturalHeight || 64;
      canvas.getContext("2d")?.drawImage(image, 0, 0);
      try {
        setFrame(canvas.toDataURL("image/png"));
      } catch {
        setFailed(true);
      }
    };
    image.onerror = () => {
      if (!cancelled) setFailed(true);
    };
    image.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);
  if (failed || !frame) {
    return <img src={src} alt={alt} draggable={false} className={className} data-emoji="" />;
  }
  return <img src={frame} alt={alt} draggable={false} className={className} data-emoji="" />;
}

function Glyph({ token, className }: { token: string; className?: string }) {
  const { custom, animated } = useContext(EmojiContext);
  const imageClass = cn("emoji inline-block h-[1.1em] w-[1.1em] align-[-0.15em]", className);
  if (token.startsWith(":")) {
    const found = custom[token.slice(1, -1)];
    if (!found) return <span className={className}>{token}</span>;
    if (!animated && found.animated) return <StillImage src={found.src} alt={token} className={imageClass} />;
    return <img src={found.src} alt={token} draggable={false} className={imageClass} data-emoji="" />;
  }
  return <img src={twemojiUrl(token)} alt={token} draggable={false} className={imageClass} data-emoji="" />;
}

export function EmojiText({ text, className }: { text: string; className?: string }) {
  const nodes: ReactNode[] = [];
  const pattern = new RegExp(TOKEN.source, "gu");
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) nodes.push(<span key={`t-${last}`}>{text.slice(last, index)}</span>);
    nodes.push(<Glyph key={`e-${index}`} token={match[0]} />);
    last = index + match[0].length;
  }
  if (last < text.length) nodes.push(<span key="tail">{text.slice(last)}</span>);
  if (nodes.length === 0) return <span className={className}>{text}</span>;
  return <span className={className}>{nodes}</span>;
}

export function Emoji({ value, className }: { value: string; className?: string }) {
  return <EmojiText text={value} className={className} />;
}