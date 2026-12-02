"use client";

import { SHORTCUTS, isMacPlatform, keyGlyph, type ShortcutCombo, type ShortcutGroup } from "@/lib/shortcuts/definitions";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@cline/ui";
import { Fragment, useEffect, useState } from "react";

const GROUPS: ShortcutGroup[] = ["General", "Navigation", "Issues", "Board", "Inbox"];

function Key({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-[5px] border border-white/[0.1] bg-white/[0.06] px-1.5 font-sans text-[11px] font-medium text-foreground/90">
      {children}
    </kbd>
  );
}

function Combo({ combo, mac }: { combo: ShortcutCombo; mac: boolean }) {
  return (
    <span className="flex items-center gap-1">
      {combo.keys.map((key, index) => (
        <Fragment key={`${key}-${index}`}>
          {combo.sequence && index > 0 ? <span className="px-0.5 text-[11px] text-muted-foreground">then</span> : null}
          <Key>{keyGlyph(key, mac)}</Key>
        </Fragment>
      ))}
    </span>
  );
}

/** Linear-style keyboard shortcuts sheet. Rendered straight from the shortcut registry. */
export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(isMacPlatform()), []);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-cheatsheet
        aria-describedby="shortcuts-description"
        className="top-[8%] max-h-[84vh] w-[min(820px,calc(100vw-2rem))] gap-0 overflow-y-auto rounded-xl border-white/[0.1] bg-surface-hover p-0 shadow-2xl"
      >
        <div className="sticky top-0 z-10 border-b border-white/[0.06] bg-surface-hover px-6 py-4">
          <DialogTitle className="text-[15px] font-semibold">Keyboard shortcuts</DialogTitle>
          <DialogDescription id="shortcuts-description" className="mt-0.5 text-[12px] text-muted-foreground">
            Shortcuts are ignored while you are typing in a field or editor.
          </DialogDescription>
        </div>
        <div className="px-6 py-5 md:columns-2 md:gap-x-12">
          {GROUPS.map((group) => (
            <section key={group} className="mb-7 break-inside-avoid">
              <h3 className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{group}</h3>
              <ul className="flex flex-col">
                {SHORTCUTS.filter((item) => item.group === group).map((item) => (
                  <li key={item.id} data-shortcut-id={item.id} className="flex min-h-9 items-center justify-between gap-4 border-b border-white/[0.04] py-1.5 last:border-b-0">
                    <span className="min-w-0">
                      <span className="block text-[13px] text-foreground">{item.label}</span>
                      {item.scope ? <span className="block text-[11px] text-muted-foreground">{item.scope}</span> : null}
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {item.combos.map((combo, index) => (
                        <Fragment key={index}>
                          {index > 0 ? <span className="text-[11px] text-muted-foreground">or</span> : null}
                          <Combo combo={combo} mac={mac} />
                        </Fragment>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
