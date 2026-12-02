"use client";

import { useEffect, useState } from "react";

type ToastItem = { id: number; title: string; description?: string };

const listeners = new Set<(toast: ToastItem) => void>();
let nextId = 1;

export function toast(title: string, description?: string) {
  const item = { id: nextId++, title, description };
  listeners.forEach((listener) => listener(item));
}

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    const listener = (item: ToastItem) => {
      setItems((current) => [...current, item].slice(-4));
      window.setTimeout(() => setItems((current) => current.filter((toast) => toast.id !== item.id)), 3200);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  if (items.length === 0) return null;
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[80] flex w-72 flex-col gap-2">
      {items.map((item) => (
        <div key={item.id} className="pointer-events-auto rounded-md border border-border bg-popover px-3 py-2 text-popover-foreground shadow-lg">
          <p className="text-sm">{item.title}</p>
          {item.description ? <p className="mt-0.5 text-xs text-muted-foreground">{item.description}</p> : null}
        </div>
      ))}
    </div>
  );
}
