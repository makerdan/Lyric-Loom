import type { ComponentType } from "react";
import {
  MessageSquare,
  FolderOpen,
  Microscope,
  FlaskConical,
  GitBranch,
  BarChart3,
  Sparkles,
  ImageIcon,
  Library,
  BookOpen,
  GraduationCap,
  ShieldAlert,
} from "lucide-react";
import type { NavItem } from "./sidebar-hierarchy";

export interface AppNavItem extends NavItem {
  icon: ComponentType<{ className?: string }>;
  /**
   * Tailwind color classes applied to the icon when the nav item is inactive.
   * Use "darker shade light / lighter shade dark" so the icon always contrasts
   * against the sidebar background in both themes.
   *
   * Section mapping:
   *   studio   → sky    (text-sky-600   dark:text-sky-400)
   *   library  → amber  (text-amber-600 dark:text-amber-400)
   *   lens     → violet (text-violet-600 dark:text-violet-400)
   *   cover-art→ rose   (text-rose-500  dark:text-rose-400)
   *   knowledge→ teal   (text-teal-600  dark:text-teal-400)
   */
  iconClassName: string;
  /** If true, this item is only shown in the sidebar for admin users. */
  adminOnly?: boolean;
}

export const navItems: AppNavItem[] = [
  {
    href: "/studio",
    label: "Studio Session",
    icon: MessageSquare,
    exact: true,
    iconClassName: "text-sky-600 dark:text-sky-400",
  },
  {
    href: "/workspace",
    label: "Song Library",
    icon: FolderOpen,
    iconClassName: "text-amber-600 dark:text-amber-400",
  },
  {
    href: "/workspace/lineage",
    label: "Song Lineage",
    icon: GitBranch,
    exact: true,
    independent: true,
    iconClassName: "text-amber-600 dark:text-amber-400",
  },
  {
    href: "/lyric-lens",
    label: "Lyric Lens",
    icon: Microscope,
    exact: true,
    iconClassName: "text-violet-600 dark:text-violet-400",
  },
  {
    href: "/lyric-lens/overview",
    label: "Song Overview",
    icon: BarChart3,
    independent: true,
    iconClassName: "text-violet-600 dark:text-violet-400",
  },
  {
    href: "/lyric-lens/rhymesmith",
    label: "RhymeSmith Toolkit",
    icon: FlaskConical,
    independent: true,
    iconClassName: "text-violet-600 dark:text-violet-400",
  },
  {
    href: "/lyric-lens/variant-forge",
    label: "Variant Forge",
    icon: GitBranch,
    independent: true,
    iconClassName: "text-violet-600 dark:text-violet-400",
  },
  {
    href: "/lyric-lens/style-discovery",
    label: "Style Discovery",
    icon: Sparkles,
    independent: true,
    iconClassName: "text-violet-600 dark:text-violet-400",
  },
  {
    href: "/lyric-lens/lyric-coach",
    label: "Lyric Coach",
    icon: GraduationCap,
    independent: true,
    iconClassName: "text-violet-600 dark:text-violet-400",
  },
  {
    href: "/cover-art",
    label: "Cover Art",
    icon: ImageIcon,
    iconClassName: "text-rose-500 dark:text-rose-400",
  },
  {
    href: "/knowledge",
    label: "Knowledge Base",
    icon: Library,
    iconClassName: "text-teal-600 dark:text-teal-400",
  },
  {
    href: "/terms",
    label: "Music Terms Database",
    icon: BookOpen,
    iconClassName: "text-teal-600 dark:text-teal-400",
  },
  {
    href: "/admin",
    label: "Admin Dashboard",
    icon: ShieldAlert,
    iconClassName: "text-zinc-500 dark:text-zinc-400",
    adminOnly: true,
  },
];
