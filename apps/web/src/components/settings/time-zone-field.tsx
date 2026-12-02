"use client";

import { Input } from "@cline/ui";
import { useMemo, useState } from "react";

export function TimeZoneField({
  value,
  onChange,
  allowEmpty = false,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  allowEmpty?: boolean;
  disabled?: boolean;
}) {
  const zones = useMemo(() => Intl.supportedValuesOf("timeZone"), []);
  const [query, setQuery] = useState("");
  const matches = zones.filter((zone) => zone.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8);
  return (
    <div className="relative w-56">
      <Input
        value={query || value}
        disabled={disabled}
        placeholder={allowEmpty ? "Workspace default" : "Search time zones"}
        aria-label="Time zone"
        onChange={(event) => setQuery(event.target.value)}
        onBlur={() => {
          if (!query.trim() && allowEmpty) onChange("");
          setQuery("");
        }}
      />
      {query ? (
        <ul className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-md border border-border bg-popover p-1 text-xs shadow-lg">
          {allowEmpty ? (
            <li>
              <button type="button" className="block w-full rounded px-2 py-1 text-left hover:bg-accent" onMouseDown={() => { onChange(""); setQuery(""); }}>
                Workspace default
              </button>
            </li>
          ) : null}
          {matches.map((zone) => (
            <li key={zone}>
              <button type="button" className="block w-full rounded px-2 py-1 text-left hover:bg-accent" onMouseDown={() => { onChange(zone); setQuery(""); }}>
                {zone}
              </button>
            </li>
          ))}
          {matches.length === 0 ? <li className="px-2 py-1 text-muted-foreground">No matches</li> : null}
        </ul>
      ) : null}
    </div>
  );
}