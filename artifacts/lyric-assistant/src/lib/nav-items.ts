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
} from "lucide-react";
import type { NavItem } from "./sidebar-hierarchy";

export interface AppNavItem extends NavItem {
  icon: ComponentType<{ className?: string }>;
}

export const navItems: AppNavItem[] = [
  { href: "/studio", label: "Studio Session", icon: MessageSquare, exact: true },
  { href: "/workspace", label: "Song Library", icon: FolderOpen },
  { href: "/workspace/lineage", label: "Song Lineage", icon: GitBranch, exact: true },
  { href: "/lyric-lens", label: "Lyric Lens", icon: Microscope, exact: true },
  { href: "/lyric-lens/overview", label: "Song Overview", icon: BarChart3 },
  { href: "/lyric-lens/rhymesmith", label: "RhymeSmith Toolkit", icon: FlaskConical },
  { href: "/lyric-lens/variant-forge", label: "Variant Forge", icon: GitBranch },
  { href: "/lyric-lens/style-discovery", label: "Style Discovery", icon: Sparkles },
  { href: "/lyric-lens/lyric-coach", label: "Lyric Coach", icon: GraduationCap },
  { href: "/cover-art", label: "Cover Art", icon: ImageIcon },
  { href: "/knowledge", label: "Knowledge Base", icon: Library },
  { href: "/terms", label: "Music Terms Database", icon: BookOpen },
];
