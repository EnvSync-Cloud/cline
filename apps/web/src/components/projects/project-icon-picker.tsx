"use client";

import { updateProjectAction } from "@/lib/actions";
import { PROJECT_ICON_CATEGORIES, PROJECT_ICON_PREFIX, ProjectIconSvg, isProjectIconToken } from "@/components/linear/project-icon";
import { ProjectGlyph } from "@/components/linear/glyphs";
import { Emoji, EmojiPicker, Popover, PopoverContent, PopoverTrigger, cn } from "@cline/ui";
import { Check, Pipette, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useProjectRunner } from "./use-project-runner";

export const PROJECT_COLORS = [
  { name: "Gray", value: "#95a2b3" },
  { name: "Slate", value: "#6b7280" },
  { name: "Indigo", value: "#5e6ad2" },
  { name: "Cyan", value: "#26b5ce" },
  { name: "Green", value: "#4cb782" },
  { name: "Yellow", value: "#f2c94c" },
  { name: "Orange", value: "#f2994a" },
  { name: "Pink", value: "#e26aa2" },
  { name: "Red", value: "#eb5757" },
];

/** 36px tinted badge. Clicking opens the Linear `Icons | Emojis` picker; every pick saves through updateProjectAction. */
export function ProjectIconPicker({ projectId, icon, color }: { projectId: string; icon: string | null; color: string }) {
  const { run } = useProjectRunner();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"icons" | "emojis">(icon && !isProjectIconToken(icon) ? "emojis" : "icons");
  const [query, setQuery] = useState("");
  const [localColor, setLocalColor] = useState(color);
  const [localIcon, setLocalIcon] = useState(icon);
  const colorInput = useRef<HTMLInputElement>(null);

  useEffect(() => setLocalColor(color), [color]);
  useEffect(() => setLocalIcon(icon), [icon]);

  const categories = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return PROJECT_ICON_CATEGORIES;
    return PROJECT_ICON_CATEGORIES.map((category) => ({ ...category, icons: category.icons.filter((item) => item.label.toLowerCase().includes(needle) || item.key.includes(needle)) })).filter((category) => category.icons.length > 0);
  }, [query]);

  function save(patch: { icon?: string | null; color?: string }) {
    if (patch.icon !== undefined) setLocalIcon(patch.icon);
    if (patch.color !== undefined) setLocalColor(patch.color);
    void run(() => updateProjectAction({ id: projectId, ...patch }));
  }

  const activeKey = isProjectIconToken(localIcon) ? localIcon : null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Change project icon"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-[filter] hover:brightness-125 data-[state=open]:brightness-125"
          style={{ background: `${localColor}26` }}
        >
          {localIcon && !isProjectIconToken(localIcon) ? <Emoji value={localIcon} className="text-[18px] leading-none" /> : <ProjectGlyph icon={localIcon} color={localColor} size={18} />}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className="w-[340px] rounded-xl border border-line-strong bg-surface-overlay p-0 text-[13px] shadow-2xl shadow-black/50">
        <div className="flex items-center gap-4 border-b border-line px-3">
          {(["icons", "emojis"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className={cn("-mb-px h-9 border-b-2 px-0.5 text-[13px] font-medium capitalize transition-colors", tab === item ? "border-[#5e6ad2] text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
            >
              {item === "icons" ? "Icons" : "Emojis"}
            </button>
          ))}
          {localIcon ? (
            <button type="button" onClick={() => save({ icon: null })} className="ml-auto inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[12px] text-muted-foreground hover:bg-white/5 hover:text-foreground">
              <X className="h-3 w-3" />
              Remove
            </button>
          ) : null}
        </div>

        {tab === "icons" ? (
          <>
            <div className="flex items-center gap-1.5 px-3 pt-3">
              {PROJECT_COLORS.map((swatch) => {
                const active = localColor.toLowerCase() === swatch.value.toLowerCase();
                return (
                  <button
                    key={swatch.value}
                    type="button"
                    title={swatch.name}
                    aria-label={swatch.name}
                    onClick={() => save({ color: swatch.value })}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full ring-offset-surface-overlay transition-transform hover:scale-110"
                    style={{ background: swatch.value }}
                  >
                    {active ? <Check className="h-3.5 w-3.5 text-black/70" strokeWidth={3} /> : null}
                  </button>
                );
              })}
              <button
                type="button"
                title="Custom color"
                aria-label="Custom color"
                onClick={() => colorInput.current?.click()}
                className="relative inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-strong text-muted-foreground hover:text-foreground"
                style={{ background: "conic-gradient(from 0deg, #eb5757, #f2c94c, #4cb782, #26b5ce, #5e6ad2, #e26aa2, #eb5757)" }}
              >
                <Pipette className="h-3 w-3 text-white mix-blend-difference" />
                <input ref={colorInput} type="color" value={/^#[0-9a-f]{6}$/i.test(localColor) ? localColor : "#5e6ad2"} onChange={(event) => setLocalColor(event.target.value)} onBlur={(event) => save({ color: event.target.value })} className="pointer-events-none absolute inset-0 opacity-0" tabIndex={-1} />
              </button>
            </div>
            <div className="px-3 pt-2.5">
              <div className="flex h-8 items-center gap-2 rounded-md border border-line-strong bg-surface-raised px-2 focus-within:border-[#5e6ad2]/70">
                <Search className="h-3.5 w-3.5 text-muted-foreground" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search icons..." className="h-full min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground/70" />
              </div>
            </div>
            <div className="max-h-[260px] overflow-y-auto px-3 pb-3 pt-1">
              {categories.length === 0 ? <p className="py-6 text-center text-[12px] text-muted-foreground">No icons found</p> : null}
              {categories.map((category) => (
                <div key={category.label}>
                  <p className="pb-1 pt-3 text-[12px] font-medium text-muted-foreground">{category.label}</p>
                  <div className="grid grid-cols-8 gap-0.5">
                    {category.icons.map(({ key, label }) => {
                      const token = `${PROJECT_ICON_PREFIX}${key}`;
                      return (
                        <button
                          key={key}
                          type="button"
                          title={label}
                          aria-label={label}
                          onClick={() => save({ icon: token })}
                          className={cn("inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/[0.06]", activeKey === token && "bg-white/[0.08]")}
                        >
                          <ProjectIconSvg token={token} color={localColor} size={16} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <EmojiPicker
            onSelect={(value) => {
              save({ icon: value });
              setOpen(false);
            }}
            className="h-[330px] w-full rounded-b-xl bg-transparent"
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
