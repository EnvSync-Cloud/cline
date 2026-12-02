"use client";

import { callConnectorToolAction, listMyConnectorsAction, testConnectorAction } from "@/lib/actions";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@cline/ui";
import { useEffect, useState } from "react";

type Connector = Awaited<ReturnType<typeof listMyConnectorsAction>>[number];

export function ToolRunner({ issueId, open, onOpenChange }: { issueId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const [connectorId, setConnectorId] = useState("");
  const [toolName, setToolName] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [asComment, setAsComment] = useState(true);
  const [asResource, setAsResource] = useState(false);
  const [result, setResult] = useState("");
  const [error, setError] = useState<string | null>(null);

  const connector = connectors.find((item) => item.id === connectorId) ?? null;
  const tool = connector?.tools.find((item) => item.name === toolName) ?? null;
  const properties = ((tool?.inputSchema.properties as Record<string, { type?: string; description?: string }> | undefined) ?? {});

  useEffect(() => {
    if (!open) return;
    void listMyConnectorsAction()
      .then((rows) => {
        setConnectors(rows.filter((row) => row.enabled));
        setConnectorId((current) => current || rows.find((row) => row.enabled)?.id || "");
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not list connectors"));
  }, [open]);

  function argsFromFields() {
    const args: Record<string, unknown> = {};
    for (const [key, schema] of Object.entries(properties)) {
      const raw = fields[key] ?? "";
      if (!raw) continue;
      if (schema.type === "number" || schema.type === "integer") args[key] = Number(raw);
      else if (schema.type === "boolean") args[key] = raw === "true";
      else args[key] = raw;
    }
    return args;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Run MCP tool</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-2 text-[13px]">
          {error ? <p className="text-red-300">{error}</p> : null}
          <select className="h-8 rounded-md border border-white/10 bg-transparent px-2" value={connectorId} onChange={(event) => { setConnectorId(event.target.value); setToolName(""); }}>
            <option value="">Connector</option>
            {connectors.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <select className="h-8 min-w-0 flex-1 rounded-md border border-white/10 bg-transparent px-2" value={toolName} onChange={(event) => setToolName(event.target.value)}>
              <option value="">Tool</option>
              {(connector?.tools ?? []).map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="h-8 rounded-md border border-white/10 px-2"
              disabled={!connectorId}
              onClick={() => {
                if (!connectorId) return;
                setError(null);
                void testConnectorAction(connectorId)
                  .then((saved) => {
                    setConnectors((current) => current.map((item) => (item.id === saved.id ? saved : item)));
                  })
                  .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Connection failed"));
              }}
            >
              Refresh tools
            </button>
          </div>
          {Object.entries(properties).map(([key, schema]) => (
            <label key={key} className="flex flex-col gap-1 text-[12px] text-muted-foreground">
              {key}
              {schema.type === "boolean" ? (
                <select className="h-8 rounded-md border border-white/10 bg-transparent px-2 text-foreground" value={fields[key] ?? ""} onChange={(event) => setFields({ ...fields, [key]: event.target.value })}>
                  <option value="">Skip</option>
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>
              ) : (
                <input className="h-8 rounded-md border border-white/10 bg-transparent px-2 text-foreground" value={fields[key] ?? ""} onChange={(event) => setFields({ ...fields, [key]: event.target.value })} />
              )}
            </label>
          ))}
          <label className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <input type="checkbox" checked={asComment} onChange={(event) => setAsComment(event.target.checked)} />
            Write the result as a comment
          </label>
          <label className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <input type="checkbox" checked={asResource} onChange={(event) => setAsResource(event.target.checked)} />
            Attach the connector URL as a resource
          </label>
          <button
            type="button"
            className="h-8 rounded-md bg-[#5e6ad2] px-3 text-white disabled:opacity-50"
            disabled={!connectorId || !toolName}
            onClick={() => {
              if (!connectorId || !toolName) return;
              setError(null);
              void callConnectorToolAction({ id: connectorId, name: toolName, args: argsFromFields(), issueId, asComment, asResource })
                .then((called) => setResult(JSON.stringify(called.result, null, 2)))
                .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Connector call failed"));
            }}
          >
            Run
          </button>
          {result ? <pre className="max-h-48 overflow-auto rounded-md bg-black/40 p-2 text-[11px]">{result}</pre> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
