import { avatarHue, initialsOf } from "./doc-comment-threads";

export function MiniAvatar({ name, seed, size = 20, ring = false }: { name: string; seed?: string; size?: number; ring?: boolean }) {
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white/90 ${ring ? "ring-2 ring-surface-raised" : ""}`}
      style={{ width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.42)), background: `hsl(${avatarHue(seed || name)} 38% 36%)` }}
    >
      {initialsOf(name)}
    </span>
  );
}
