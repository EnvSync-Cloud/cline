"use client";

import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { settingsInputClass } from "./settings-card";

export type CatalogCard = {
  id: string;
  slug: string;
  label: string;
  category: string;
  description: string;
  capabilities: string[];
  href: string;
  connected: boolean;
  statusLabel: string;
};

const CATEGORY_ORDER = [
  "Engineering",
  "Bug Reporting",
  "Observability",
  "Analytics",
  "Automations",
  "Customer Experience",
  "Security & Compliance",
  "Collaboration",
  "Media & Design",
  "AI & Agents",
  "Workspace",
];

export function IntegrationsDirectory({ cards }: { cards: CatalogCard[] }) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter((card) => `${card.label} ${card.description} ${card.category} ${card.capabilities.join(" ")}`.toLowerCase().includes(q));
  }, [cards, query]);
  const groups = new Map<string, CatalogCard[]>();
  for (const card of filtered) {
    const list = groups.get(card.category) ?? [];
    list.push(card);
    groups.set(card.category, list);
  }
  const categories = [...groups.keys()].sort((a, b) => {
    const ai = CATEGORY_ORDER.indexOf(a);
    const bi = CATEGORY_ORDER.indexOf(b);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  return (
    <div className="flex flex-col gap-6">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search integrations"
          className={`${settingsInputClass} pl-8`}
        />
      </label>
      {categories.length === 0 ? <p className="text-[13px] text-ink-muted">No integrations match that search.</p> : null}
      {categories.map((category) => (
        <section key={category}>
          <h2 className="mb-2 px-0.5 text-[13px] font-medium text-foreground">{category}</h2>
          <div className="overflow-hidden rounded-[8px] border border-line bg-surface-raised">
            {groups.get(category)!.map((card) => (
              <Link key={card.id} href={card.href} className="group flex min-h-[72px] items-center gap-3 border-t border-surface-hover px-4 py-3 first:border-t-0 hover:bg-white/[0.02]">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-line-strong bg-surface-hover text-[12px] font-semibold uppercase text-[#a5b4fc]">
                  {card.label.slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="text-[13px] font-medium text-ink">{card.label}</span>
                    {card.connected ? (
                      <span className="inline-flex h-[18px] items-center rounded-full border border-[#4cb782]/30 bg-[#4cb782]/[0.08] px-1.5 text-[10px] text-[#7fd1a6]">Connected</span>
                    ) : (
                      <span className="inline-flex h-[18px] items-center rounded-full border border-line-strong px-1.5 text-[10px] text-ink-muted">Connect</span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-[12px] text-ink-muted">{card.description}</span>
                  {card.capabilities.length > 0 ? (
                    <span className="mt-1.5 flex flex-wrap gap-1">
                      {card.capabilities.map((cap) => (
                        <span key={cap} className="rounded-[4px] border border-line-strong px-1.5 py-px text-[10px] uppercase tracking-wide text-ink-muted">
                          {cap}
                        </span>
                      ))}
                    </span>
                  ) : null}
                </span>
                <span className="hidden text-[12px] text-ink-muted sm:inline">{card.statusLabel}</span>
                <ChevronRight className="h-4 w-4 text-ink-faint transition-colors group-hover:text-ink" />
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
