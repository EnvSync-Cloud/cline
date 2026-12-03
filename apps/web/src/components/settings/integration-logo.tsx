import type { ReactNode } from "react";
import { resolveIntegrationLogo, type CustomLogoId } from "./integration-marks";

export function IntegrationLogo({ slug, label }: { slug: string; label: string }) {
  const mark = resolveIntegrationLogo(slug);
  if (!mark) {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-line-strong bg-surface-hover text-[12px] font-semibold uppercase text-[#a5b4fc]">
        {label.slice(0, 1)}
      </span>
    );
  }
  if (mark.kind === "custom") return <CustomLogo id={mark.id} />;
  const light = mark.bg === "#F4F4F5" || mark.bg.toLowerCase() === "#ffffff";
  return (
    <Tile bg={mark.bg} light={light}>
      <svg viewBox={mark.viewBox} className={mark.wide ? "h-4 w-8" : "h-5 w-5"} fill={mark.fg} aria-hidden>
        {mark.paths.map((d, index) => (
          <path key={index} d={d} fillRule="evenodd" />
        ))}
      </svg>
    </Tile>
  );
}

function Tile({ bg, light, children }: { bg: string; light?: boolean; children: ReactNode }) {
  return (
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[8px] ${light ? "border border-black/10" : ""}`} style={{ background: bg }} aria-hidden>
      {children}
    </span>
  );
}

function CustomLogo({ id }: { id: CustomLogoId }) {
  if (id === "slack") {
    return (
      <Tile bg="#FFFFFF" light>
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
          <path fill="#2EB67D" d="M6.2 6.2h3.2v11.6H6.2z" />
          <path fill="#2EB67D" d="M3 6.2h3.2v3.2H3z" />
          <path fill="#ECB22E" d="M6.2 6.2h11.6v3.2H6.2z" />
          <path fill="#ECB22E" d="M14.6 3h3.2v3.2h-3.2z" />
          <path fill="#E01E5A" d="M14.6 6.2h3.2v11.6h-3.2z" />
          <path fill="#E01E5A" d="M17.8 14.6H21v3.2h-3.2z" />
          <path fill="#36C5F0" d="M6.2 14.6h11.6V17.8H6.2z" />
          <path fill="#36C5F0" d="M6.2 17.8h3.2V21H6.2z" />
        </svg>
      </Tile>
    );
  }
  if (id === "jam") {
    return (
      <Tile bg="#FFFFFF" light>
        <svg viewBox="5 3 22 31" className="h-7 w-7" aria-hidden>
          <path fill="#1C2024" d="M16 4c6 1 10 7 10 14 0 6-4 10-10 11-6-1-10-5-10-11C6 11 10 5 16 4z" />
          <path fill="#FF4063" d="M16 7.2c4.6.6 7.6 4.8 7.6 10.2 0 4.4-2.8 7.4-7.6 8.2-4.8-.8-7.6-3.8-7.6-8.2 0-5.4 3-9.6 7.6-10.2z" />
          <circle fill="#1C2024" cx="12.2" cy="15.2" r="1.35" />
          <circle fill="#1C2024" cx="19.8" cy="15.2" r="1.35" />
          <circle fill="#1C2024" cx="16" cy="11.4" r="1.2" />
          <path fill="#9FF065" d="M12.2 28.4c1.2 2.2 2.4 3.2 3.8 3.4 1.4-.2 2.6-1.2 3.8-3.4-1.6.6-2.6.8-3.8.8s-2.2-.2-3.8-.8z" />
          <path fill="#1C2024" d="M13.2 29.2c.8 1.2 1.6 1.8 2.8 1.9 1.2-.1 2-.7 2.8-1.9-.9.3-1.8.5-2.8.5s-1.9-.2-2.8-.5z" />
        </svg>
      </Tile>
    );
  }
  if (id === "incident-io") {
    return (
      <Tile bg="#FF4F2A">
        <svg viewBox="6.4 0.6 12.2 19.6" className="h-6 w-6" aria-hidden>
          <path
            fill="#fff"
            fillRule="evenodd"
            d="M12 1.2c.4 2.4-.6 4-1.8 5.6C8.4 8.8 7.2 10.4 7.2 13.2 7.2 16.8 9.4 19.2 12.2 19.6 15.2 20 17.6 18 17.8 15.2 18 13.4 17.4 12 16.6 11c.6 1.2.2 2.4-.6 3.2.8-1.8.2-3.6-1-5.2C14.2 6.6 13.2 3.8 12 1.2zm.2 9.6c1 .7 1.6 1.6 1.5 2.6-.2 1.1-1.1 1.8-2.1 1.5-.8-.3-1.2-1-.8-2 .3-.8.8-1.5 1.4-2.1zM11.2 16.2h1.6V19.8h-1.6z"
          />
        </svg>
      </Tile>
    );
  }
  if (id === "triggerdev") {
    return (
      <Tile bg="#111111">
        <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
          <path fill="url(#integration-trigger-gradient)" fillRule="evenodd" d="M12 1.6 22.4 22H1.6L12 1.6zM12 8.4 6.8 18.2h3.2v-3.2l2.6 3.2h4.2L12 8.4z" />
          <defs>
            <linearGradient id="integration-trigger-gradient" x1="12" y1="22" x2="12" y2="1" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#3DDC4A" />
              <stop offset="1" stopColor="#D6F25C" />
            </linearGradient>
          </defs>
        </svg>
      </Tile>
    );
  }
  if (id === "drata") {
    return (
      <Tile bg="#0C2430">
        <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
          <path fill="#fff" d="M10 3.2h1.4C16.6 3.2 20 6.6 20 12s-3.4 8.8-8.6 8.8H10V16h1.2c2.6 0 4.4-1.8 4.4-4s-1.8-4-4.4-4H10V3.2z" />
          <path fill="#fff" d="M8.2 12 3.2 8.2 8.4 4.4 12.2 8.4 8.4 12.4 12.2 16.4 8.4 20.4 3.2 16.6 8.2 12z" />
        </svg>
      </Tile>
    );
  }
  return (
    <Tile bg="#C084FC">
      <svg viewBox="0 0 48 48" className="h-8 w-8" aria-hidden>
        <circle cx="24" cy="24" r="18" fill="#C084FC" />
        <path fill="#3B0764" d="M16 28c1 6 2 12 3 14h10c-1-3-1-8 0-14-2 2-6 3-8 2-2-.4-4-1-5-2z" />
        <ellipse cx="22" cy="24" rx="9" ry="7.2" fill="#3B0764" />
        <path fill="#3B0764" d="M14 20c-.4-9 3.2-14 5.2-10.5 1.2 2.2.6 7-.8 9.2z" />
        <path fill="#3B0764" d="M18.5 18.5c.4-8 4.6-11 6-6.5.6 2.2 0 6-1.6 8z" />
        <path fill="#EDE9FE" d="M15.2 16.5c.1-3.2 1.2-5.2 2-3.4.3 1.2-.1 3-.8 4z" />
        <ellipse cx="29.5" cy="26.5" rx="6.2" ry="4.2" fill="#3B0764" />
        <ellipse cx="30.2" cy="27.2" rx="4.4" ry="2.8" fill="#fff" />
        <path fill="#3B0764" d="M28.2 27.6c1.2.9 3.2.9 4.4-.1.2.7-.2 1.3-1.4 1.6-1.4.4-2.6.1-3-.5z" />
        <circle cx="20.2" cy="22.4" r="1.15" fill="#fff" />
      </svg>
    </Tile>
  );
}
