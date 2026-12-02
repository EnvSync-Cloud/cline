import type { ReleaseTree } from "@cline/db";
import Link from "next/link";

export function ReleaseTreeView({ tree, compact = false }: { tree: ReleaseTree; compact?: boolean }) {
  return (
    <section className="rounded-lg border border-white/[0.06] bg-[#141517] p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[13px] font-medium text-[#e6e6e8]">Release map</h2>
        <p className="text-[12px] text-[#8a8b91]">{tree.current ? `Reached ${tree.current}` : "No deployment events yet"}</p>
      </div>
      <div className="flex items-start">
        {tree.environments.map((environment, index) => {
          const reached = environment.events.some((event) => event.status === "succeeded");
          const current = tree.current === environment.id;
          return (
            <div key={environment.id} className="flex min-w-0 flex-1">
              {index > 0 ? <div className="mt-[7px] h-px w-3 shrink-0 bg-white/15" aria-hidden /> : null}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${current ? "bg-[#5e6ad2]" : reached ? "bg-[#4cb782]" : "bg-[#3a3b40]"}`} />
                  <span className="text-[13px] text-[#e6e6e8]">{environment.label}</span>
                  <span className="text-[12px] text-[#6b6c72]">{environment.events.length}</span>
                </div>
                {compact ? null : (
                  <ul className="mt-2 space-y-1">
                    {environment.events.length === 0 ? <li className="text-[12px] text-[#6b6c72]">No events</li> : null}
                    {environment.events.slice(-4).map((event) => (
                      <li key={event.id} className="truncate text-[12px] text-[#c6c6ca]">
                        <span className={event.status === "succeeded" ? "text-[#7fd1a6]" : "text-red-300"}>{event.status}</span>
                        {event.scriptName ? ` · ${event.scriptName}` : ""}
                        {event.issueKey ? ` · ${event.issueKey}` : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {compact || tree.issues.length === 0 ? null : (
        <div className="mt-4 border-t border-white/[0.06] pt-3">
          <h3 className="mb-2 text-[13px] font-medium text-[#e6e6e8]">Linked issues</h3>
          <ul className="flex flex-col gap-1">
            {tree.issues.map((issue) => (
              <li key={issue.id} className="truncate text-[13px]">
                <Link href={`/issues/${issue.key}`} className="text-[#8b93e8]">{issue.key}</Link>
                <span className="ml-2 text-[#8a8b91]">{issue.title}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
