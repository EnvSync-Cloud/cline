import {
  Activity,
  Anchor,
  Archive,
  Atom,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Box,
  Brain,
  Briefcase,
  Bug,
  Building2,
  Calendar,
  Camera,
  Cloud,
  Code2,
  Coffee,
  Compass,
  Cpu,
  CreditCard,
  Database,
  DollarSign,
  Feather,
  Flag,
  Flame,
  Folder,
  Gamepad2,
  Gift,
  GitBranch,
  Globe,
  GraduationCap,
  Heart,
  Home,
  Image as ImageIcon,
  Key,
  Layers,
  Lightbulb,
  Lock,
  Mail,
  Map as MapIcon,
  MessageSquare,
  Mic,
  Monitor,
  Music,
  Package,
  Palette,
  PenTool,
  Phone,
  Puzzle,
  Rocket,
  Server,
  Settings,
  Shield,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Star,
  Target,
  Terminal,
  Trophy,
  TrendingUp,
  Truck,
  Users,
  Video,
  Wallet,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";

/** Icons a project can use. Stored in `projects.icon` as `icon:<key>`; anything else is treated as an emoji. */
export const PROJECT_ICON_PREFIX = "icon:";

export type ProjectIconCategory = { label: string; icons: { key: string; label: string; Icon: LucideIcon }[] };

function entry(key: string, label: string, Icon: LucideIcon) {
  return { key, label, Icon };
}

export const PROJECT_ICON_CATEGORIES: ProjectIconCategory[] = [
  {
    label: "General",
    icons: [
      entry("box", "Box", Box),
      entry("folder", "Folder", Folder),
      entry("layers", "Layers", Layers),
      entry("package", "Package", Package),
      entry("archive", "Archive", Archive),
      entry("briefcase", "Briefcase", Briefcase),
      entry("star", "Star", Star),
      entry("heart", "Heart", Heart),
      entry("flag", "Flag", Flag),
      entry("target", "Target", Target),
      entry("compass", "Compass", Compass),
      entry("anchor", "Anchor", Anchor),
      entry("puzzle", "Puzzle", Puzzle),
      entry("home", "Home", Home),
      entry("gift", "Gift", Gift),
      entry("trophy", "Trophy", Trophy),
    ],
  },
  {
    label: "Engineering",
    icons: [
      entry("code", "Code", Code2),
      entry("terminal", "Terminal", Terminal),
      entry("bug", "Bug", Bug),
      entry("git-branch", "Git branch", GitBranch),
      entry("cpu", "CPU", Cpu),
      entry("database", "Database", Database),
      entry("server", "Server", Server),
      entry("cloud", "Cloud", Cloud),
      entry("globe", "Globe", Globe),
      entry("zap", "Zap", Zap),
      entry("wrench", "Wrench", Wrench),
      entry("settings", "Settings", Settings),
      entry("bot", "Bot", Bot),
      entry("brain", "Brain", Brain),
      entry("atom", "Atom", Atom),
      entry("shield", "Shield", Shield),
      entry("lock", "Lock", Lock),
      entry("key", "Key", Key),
    ],
  },
  {
    label: "Product & design",
    icons: [
      entry("rocket", "Rocket", Rocket),
      entry("lightbulb", "Lightbulb", Lightbulb),
      entry("sparkles", "Sparkles", Sparkles),
      entry("palette", "Palette", Palette),
      entry("pen-tool", "Pen tool", PenTool),
      entry("feather", "Feather", Feather),
      entry("image", "Image", ImageIcon),
      entry("camera", "Camera", Camera),
      entry("video", "Video", Video),
      entry("music", "Music", Music),
      entry("mic", "Microphone", Mic),
      entry("monitor", "Monitor", Monitor),
      entry("smartphone", "Smartphone", Smartphone),
      entry("gamepad", "Gamepad", Gamepad2),
      entry("flame", "Flame", Flame),
    ],
  },
  {
    label: "Business",
    icons: [
      entry("bar-chart", "Chart", BarChart3),
      entry("trending-up", "Trending up", TrendingUp),
      entry("activity", "Activity", Activity),
      entry("dollar", "Dollar", DollarSign),
      entry("wallet", "Wallet", Wallet),
      entry("credit-card", "Credit card", CreditCard),
      entry("shopping-cart", "Shopping cart", ShoppingCart),
      entry("truck", "Truck", Truck),
      entry("building", "Building", Building2),
      entry("users", "Users", Users),
      entry("mail", "Mail", Mail),
      entry("message", "Message", MessageSquare),
      entry("phone", "Phone", Phone),
      entry("calendar", "Calendar", Calendar),
      entry("bell", "Bell", Bell),
      entry("book", "Book", BookOpen),
      entry("graduation", "Graduation cap", GraduationCap),
      entry("map", "Map", MapIcon),
      entry("coffee", "Coffee", Coffee),
    ],
  },
];

const ICON_BY_KEY = new Map(PROJECT_ICON_CATEGORIES.flatMap((category) => category.icons.map((item) => [item.key, item.Icon] as const)));

export function isProjectIconToken(value: string | null | undefined): value is string {
  return Boolean(value && value.startsWith(PROJECT_ICON_PREFIX));
}

export function projectIconKey(value: string | null | undefined): string | null {
  return isProjectIconToken(value) ? value.slice(PROJECT_ICON_PREFIX.length) : null;
}

/** Renders a stored `icon:<key>` token in the given colour. Falls back to a box when the key is unknown. */
export function ProjectIconSvg({ token, color, size = 14, className }: { token: string; color?: string | null; size?: number; className?: string }) {
  const Icon = ICON_BY_KEY.get(projectIconKey(token) ?? "") ?? Box;
  return <Icon width={size} height={size} strokeWidth={2} color={color || "#5e6ad2"} className={className ?? "shrink-0"} aria-hidden />;
}
