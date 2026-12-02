"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { cn } from "../cn";

const TabsContext = createContext<{ value: string; setValue: (value: string) => void } | null>(null);

function Tabs({ value, defaultValue, onValueChange, children, className }: { value?: string; defaultValue?: string; onValueChange?: (value: string) => void; children: ReactNode; className?: string }) {
  const [internal, setInternal] = useState(defaultValue ?? "");
  const current = value ?? internal;
  return (
    <TabsContext.Provider
      value={{
        value: current,
        setValue: (next) => {
          setInternal(next);
          onValueChange?.(next);
        },
      }}
    >
      <div className={className}>{children}</div>
    </TabsContext.Provider>
  );
}

function TabsList({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex gap-1 border-b border-border", className)}>{children}</div>;
}

function TabsTrigger({ value, children }: { value: string; children: ReactNode }) {
  const ctx = useContext(TabsContext);
  const active = ctx?.value === value;
  return (
    <button
      type="button"
      onClick={() => ctx?.setValue(value)}
      className={cn("border-b px-3 py-1.5 text-xs", active ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
    >
      {children}
    </button>
  );
}

function TabsContent({ value, children, className }: { value: string; children: ReactNode; className?: string }) {
  const ctx = useContext(TabsContext);
  if (ctx?.value !== value) return null;
  return <div className={cn("pt-4", className)}>{children}</div>;
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
