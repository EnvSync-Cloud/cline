"use client";

import { usePreferences } from "@/components/providers/preferences-provider";
import type { DiagramStyle } from "@cline/config";
import { useEffect, useId, useRef, useState } from "react";

const MERMAID = {
  darkMode: true,
  background: "transparent",
  primaryColor: "#2a315f",
  primaryTextColor: "#ededed",
  primaryBorderColor: "#8b96f0",
  secondaryColor: "#1c1c1c",
  tertiaryColor: "#141414",
  lineColor: "#b4b8c8",
  textColor: "#ededed",
  mainBkg: "#2a315f",
  nodeBorder: "#8b96f0",
  clusterBkg: "#161616",
  titleColor: "#ededed",
  edgeLabelBackground: "#171717",
  fontFamily: "inherit",
};

const UML = {
  darkMode: true,
  background: "transparent",
  primaryColor: "#111111",
  primaryTextColor: "#f3f3f3",
  primaryBorderColor: "#f3f3f3",
  secondaryColor: "#111111",
  tertiaryColor: "#0d0d0d",
  lineColor: "#f3f3f3",
  textColor: "#f3f3f3",
  mainBkg: "#111111",
  nodeBorder: "#f3f3f3",
  clusterBkg: "#111111",
  titleColor: "#f3f3f3",
  noteBkgColor: "#111111",
  noteTextColor: "#f3f3f3",
  noteBorderColor: "#f3f3f3",
  actorBkg: "#111111",
  actorBorder: "#f3f3f3",
  actorTextColor: "#f3f3f3",
  signalColor: "#f3f3f3",
  signalTextColor: "#f3f3f3",
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
};

const UML_CSS = `
  .node rect, .node polygon, .node path, .node circle, .node ellipse, .node foreignObject { rx: 0 !important; ry: 0 !important; }
  .node rect, .node polygon, .node circle { stroke-width: 1.5px !important; }
  .edgePath .path { stroke-width: 1.25px !important; }
  .edgeLabel, .label { font-style: normal; }
`;

function safeId(raw: string): string {
  return `cline${raw.replace(/[^a-zA-Z0-9]/g, "")}`;
}

export function Diagram({ source, onStatus }: { source: string; onStatus?: (status: "loading" | "ready" | "error") => void }) {
  const { preferences } = usePreferences();
  const reactId = useId();
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const style: DiagramStyle = preferences.diagramStyle;
  const statusRef = useRef(onStatus);
  statusRef.current = onStatus;

  useEffect(() => {
    let cancelled = false;
    const id = safeId(reactId);
    setSvg(null);
    setError(null);
    statusRef.current?.("loading");
    void (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "base",
          fontFamily: style === "uml" ? UML.fontFamily : "inherit",
          themeVariables: style === "uml" ? UML : MERMAID,
          themeCSS: style === "uml" ? UML_CSS : undefined,
        });
        const rendered = await mermaid.render(id, source.trim());
        if (!cancelled) {
          setSvg(rendered.svg);
          statusRef.current?.("ready");
        }
      } catch (cause) {
        document.getElementById(id)?.remove();
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Could not render the diagram.");
          statusRef.current?.("error");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [source, style, reactId]);

  if (error) {
    return <p className="text-xs text-muted-foreground">{error}</p>;
  }
  if (!svg) return <p className="my-2 text-xs text-muted-foreground">Rendering diagram…</p>;
  return <div className="my-2 overflow-x-auto rounded-md border border-border bg-card/30 p-3 [&_svg]:max-w-full" dangerouslySetInnerHTML={{ __html: svg }} />;
}