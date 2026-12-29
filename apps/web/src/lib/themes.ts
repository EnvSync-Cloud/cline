export const THEME_IDS = ["linear-dark", "obsidian", "midnight", "charcoal", "paper"] as const;

export type ThemeId = (typeof THEME_IDS)[number];

export const DEFAULT_THEME: ThemeId = "linear-dark";

export const THEME_STORAGE_KEY = "cline.theme";

export type ThemeSwatches = {
  base: string;
  panel: string;
  raised: string;
  line: string;
  ink: string;
  accent: string;
};

type ThemeDefinition = {
  id: ThemeId;
  name: string;
  description: string;
  swatches: ThemeSwatches;
};

const ACCENT = "#5e6ad2";

export const THEMES: ThemeDefinition[] = [
  {
    id: "linear-dark",
    name: "Linear Dark",
    description: "Neutral charcoal surfaces, close to a dark Notion workspace.",
    swatches: { base: "#191919", panel: "#202020", raised: "#2a2a2a", line: "#333333", ink: "#e8e8e8", accent: ACCENT },
  },
  {
    id: "obsidian",
    name: "Obsidian",
    description: "OLED near-black with crisp borders.",
    swatches: { base: "#050506", panel: "#0a0a0c", raised: "#111114", line: "#2e2e36", ink: "#f2f2f4", accent: ACCENT },
  },
  {
    id: "midnight",
    name: "Midnight",
    description: "Slate indigo panels and subtle blue borders.",
    swatches: { base: "#0b101b", panel: "#111827", raised: "#172033", line: "#2a3a52", ink: "#e6eaf3", accent: ACCENT },
  },
  {
    id: "charcoal",
    name: "Charcoal",
    description: "Warm espresso base with stone borders.",
    swatches: { base: "#141210", panel: "#1c1917", raised: "#24201c", line: "#3f3832", ink: "#f0ebe6", accent: ACCENT },
  },
  {
    id: "paper",
    name: "Paper",
    description: "Warm white page and a soft gray sidebar.",
    swatches: { base: "#ffffff", panel: "#f7f7f5", raised: "#ffffff", line: "#e9e9e7", ink: "#37352f", accent: ACCENT },
  },
];

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && (THEME_IDS as readonly string[]).includes(value);
}

export function themeIdFromUnknown(value: unknown): ThemeId {
  return isThemeId(value) ? value : DEFAULT_THEME;
}

/**
 * Runs from <head> before first paint. A server-rendered non-default theme (signed-in user) wins;
 * otherwise the localStorage mirror applies. Maps legacy "dark" onto the default palette.
 */
export const themeInitScript = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t==="dark")t=${JSON.stringify(DEFAULT_THEME)};var allow=${JSON.stringify([...THEME_IDS])};var d=document.documentElement,s=d.getAttribute("data-theme");if(allow.indexOf(t)!==-1&&(!s||s==="dark"||s===${JSON.stringify(DEFAULT_THEME)})){d.setAttribute("data-theme",t);s=t;}if((s||"")===${JSON.stringify("paper")})d.classList.remove("dark");else d.classList.add("dark");}catch(e){}})();`;
