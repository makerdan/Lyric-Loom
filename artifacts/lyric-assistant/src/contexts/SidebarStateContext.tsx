import { createContext, useContext, useState, type ReactNode } from "react";

const SIDEBAR_COLLAPSED_KEY = "lyric-loom-sidebar-collapsed";
const SIDEBAR_GROUPS_KEY = "lyric-loom-sidebar-groups";

interface SidebarStateValue {
  collapsed: boolean;
  setCollapsed: (next: boolean) => void;
  collapsedGroups: Record<string, boolean>;
  setCollapsedGroups: (updater: (prev: Record<string, boolean>) => Record<string, boolean>) => void;
}

const SidebarStateContext = createContext<SidebarStateValue | null>(null);

export function SidebarStateProvider({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsedRaw] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
    } catch {
      return false;
    }
  });

  const [collapsedGroups, setCollapsedGroupsRaw] = useState<Record<string, boolean>>(() => {
    const defaults: Record<string, boolean> = { "/workspace": true, "/lyric-lens": true };
    try {
      const raw = localStorage.getItem(SIDEBAR_GROUPS_KEY);
      return raw ? { ...defaults, ...JSON.parse(raw) } : defaults;
    } catch {
      return defaults;
    }
  });

  const setCollapsed = (next: boolean) => {
    setCollapsedRaw(next);
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
    } catch {}
  };

  const setCollapsedGroups = (
    updater: (prev: Record<string, boolean>) => Record<string, boolean>,
  ) => {
    setCollapsedGroupsRaw((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(SIDEBAR_GROUPS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  return (
    <SidebarStateContext.Provider
      value={{ collapsed, setCollapsed, collapsedGroups, setCollapsedGroups }}
    >
      {children}
    </SidebarStateContext.Provider>
  );
}

export function useSidebarState(): SidebarStateValue {
  const ctx = useContext(SidebarStateContext);
  if (!ctx) throw new Error("useSidebarState must be used inside SidebarStateProvider");
  return ctx;
}
