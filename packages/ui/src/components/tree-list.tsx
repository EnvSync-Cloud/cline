import { cn } from "../cn";

export type TreeNode = { id: string; label: string; hint?: string; children?: TreeNode[] };

function Branch({ nodes, depth, onSelect }: { nodes: TreeNode[]; depth: number; onSelect?: (id: string) => void }) {
  return (
    <ul className="flex flex-col">
      {nodes.map((node) => (
        <li key={node.id}>
          <button type="button" className={cn("flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs hover:bg-accent")} style={{ paddingLeft: 8 + depth * 12 }} onClick={() => onSelect?.(node.id)}>
            <span className="truncate">{node.label}</span>
            {node.hint ? <span className="ml-auto shrink-0 font-mono text-[10px] text-muted-foreground">{node.hint}</span> : null}
          </button>
          {node.children && node.children.length > 0 ? <Branch nodes={node.children} depth={depth + 1} onSelect={onSelect} /> : null}
        </li>
      ))}
    </ul>
  );
}

function TreeList({ nodes, onSelect, className }: { nodes: TreeNode[]; onSelect?: (id: string) => void; className?: string }) {
  if (nodes.length === 0) return <p className="px-2 py-3 text-xs text-muted-foreground">Nothing here yet.</p>;
  return (
    <div className={className}>
      <Branch nodes={nodes} depth={0} onSelect={onSelect} />
    </div>
  );
}

export { TreeList };
