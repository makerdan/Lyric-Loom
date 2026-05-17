import React, { useState, useRef, useEffect, useCallback } from "react";
import { Link, useLocation } from "wouter";
import type { SectionId } from "@/lib/help-center-engine";
import {
  Settings,
  CreditCard,
  LogOut,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  BarChart3,
  AlertTriangle,
  Database,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useUser, useClerk } from "@clerk/react";
import {
  useGetSettings,
  useUpdateSettings,
  getGetSettingsQueryKey,
} from "@workspace/api-client-react";
import { useUserPreferences } from "@/contexts/UserPreferencesContext";
import { useNavigationGuard } from "@/contexts/NavigationGuardContext";
import { cn } from "@/lib/utils";
import { useSidebarState } from "@/contexts/SidebarStateContext";
import { isChildItem, isNavItemActive, isParentItem, getParentHref } from "@/lib/sidebar-hierarchy";
import { navItems } from "@/lib/nav-items";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";
import { CommandPalette } from "@/components/command-palette";
import { IndexerProgressIndicator } from "@/components/indexer-progress-indicator";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

function UserMenu({ collapsed }: { collapsed: boolean }) {
  const { user, isLoaded } = useUser();
  const { signOut } = useClerk();
  const { data: settings } = useGetSettings();
  const { profileImage } = useUserPreferences();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  if (!isLoaded) return null;

  const displayName =
    settings?.displayName ||
    user?.fullName ||
    user?.username ||
    user?.primaryEmailAddress?.emailAddress?.split("@")[0] ||
    "User";
  const initials = displayName.slice(0, 2).toUpperCase();

  const avatarSrc = profileImage || user?.imageUrl || null;

  const isAdmin = !!settings?.isAdmin;

  const avatarImg = avatarSrc ? (
    <img
      src={avatarSrc}
      alt={displayName}
      className="w-8 h-8 rounded-full border border-border shrink-0 object-cover"
    />
  ) : (
    <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-[13px] font-bold font-mono border border-primary/30 shrink-0 text-primary">
      {initials}
    </div>
  );

  // In the collapsed sidebar there's no room for a pill, so we anchor a small
  // primary-colored dot to the avatar's bottom-right corner — consistent with
  // common "online status"/badge patterns and visible at a glance.
  const avatar = (
    <span className="relative inline-block">
      {avatarImg}
      {isAdmin && (
        <span
          aria-hidden="true"
          data-testid="admin-avatar-dot"
          className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-primary border-2 border-background"
        />
      )}
    </span>
  );

  const adminBadge = isAdmin ? (
    <Badge
      variant="outline"
      data-testid="admin-mode-badge"
      title="Admin mode active — tier and quota gates are bypassed for your account."
      className="text-[10px] px-1.5 py-0 h-5 leading-none uppercase tracking-wider text-primary border-primary/40 bg-primary/10 shrink-0"
    >
      Admin
    </Badge>
  ) : null;

  if (collapsed) {
    return (
      <div className="relative flex justify-center" ref={menuRef}>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              onClick={() => setOpen((v) => !v)}
              aria-label={isAdmin ? `User menu (admin mode)` : "User menu"}
            >
              {avatar}
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {displayName}
            {isAdmin && (
              <>
                <span className="block text-[10px] uppercase tracking-wider text-primary mt-0.5">
                  Admin mode
                </span>
                <span className="block text-[10px] text-muted-foreground max-w-[180px] mt-0.5 normal-case tracking-normal">
                  Tier and quota gates are bypassed for your account.
                </span>
              </>
            )}
          </TooltipContent>
        </Tooltip>

        {open && (
          <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 rounded-md border border-border bg-card shadow-lg z-50 overflow-hidden w-40">
            <Link
              href="/settings"
              className="flex items-center gap-2 px-3 py-2 text-[15px] font-bold text-foreground hover:bg-muted transition-colors"
              onClick={() => setOpen(false)}
              data-testid="nav-settings"
            >
              <Settings className="w-4 h-4 text-muted-foreground" />
              Settings
            </Link>
            <Link
              href="/pricing"
              className="flex items-center gap-2 px-3 py-2 text-[15px] font-bold text-foreground hover:bg-muted transition-colors"
              onClick={() => setOpen(false)}
              data-testid="nav-pricing-collapsed"
            >
              <CreditCard className="w-4 h-4 text-muted-foreground" />
              Pricing
            </Link>
            {settings?.isAdmin && (
              <Link
                href="/admin/search-analytics"
                className="flex items-center gap-2 px-3 py-2 text-[15px] font-bold text-foreground hover:bg-muted transition-colors"
                onClick={() => setOpen(false)}
                data-testid="nav-search-analytics-collapsed"
              >
                <BarChart3 className="w-4 h-4 text-muted-foreground" />
                Analytics
              </Link>
            )}
            {settings?.isAdmin && (
              <Link
                href="/admin/crash-history"
                className="flex items-center gap-2 px-3 py-2 text-[15px] font-bold text-foreground hover:bg-muted transition-colors"
                onClick={() => setOpen(false)}
                data-testid="nav-crash-history-collapsed"
              >
                <AlertTriangle className="w-4 h-4 text-muted-foreground" />
                Crash History
              </Link>
            )}
            {settings?.isAdmin && (
              <Link
                href="/admin/autosave-health"
                className="flex items-center gap-2 px-3 py-2 text-[15px] font-bold text-foreground hover:bg-muted transition-colors"
                onClick={() => setOpen(false)}
                data-testid="nav-autosave-health-collapsed"
              >
                <Database className="w-4 h-4 text-muted-foreground" />
                Autosave Health
              </Link>
            )}
            <button
              onClick={() => signOut({ redirectUrl: "/" })}
              className="flex items-center gap-2 px-3 py-2 text-[15px] font-bold text-destructive hover:bg-destructive/10 transition-colors w-full text-left"
              data-testid="btn-sign-out"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 w-full px-2 py-2 rounded-md hover:bg-muted transition-colors text-left"
        aria-label="User menu"
      >
        {avatar}
        <div className="flex flex-col flex-1 min-w-0">
          <span className="flex items-center gap-1.5 min-w-0">
            <span className="text-[15px] font-bold leading-none truncate">{displayName}</span>
            {adminBadge}
          </span>
          <span className="text-[13px] font-bold text-muted-foreground mt-1 truncate">
            {user?.primaryEmailAddress?.emailAddress ?? ""}
          </span>
        </div>
        <ChevronDown
          className={cn(
            "w-3 h-3 text-muted-foreground transition-transform shrink-0",
            open && "rotate-180",
          )}
        />
      </button>

      {open && (
        <div className="absolute bottom-full left-0 right-0 mb-2 rounded-md border border-border bg-card shadow-lg z-50 overflow-hidden">
          <Link
            href="/settings"
            className="flex items-center gap-2 px-3 py-2 text-[15px] font-bold text-foreground hover:bg-muted transition-colors"
            onClick={() => setOpen(false)}
            data-testid="nav-settings"
          >
            <Settings className="w-4 h-4 text-muted-foreground" />
            Settings
          </Link>
          <Link
            href="/pricing"
            className="flex items-center gap-2 px-3 py-2 text-[15px] font-bold text-foreground hover:bg-muted transition-colors"
            onClick={() => setOpen(false)}
            data-testid="nav-pricing"
          >
            <CreditCard className="w-4 h-4 text-muted-foreground" />
            Pricing
          </Link>
          {settings?.isAdmin && (
            <Link
              href="/admin/search-analytics"
              className="flex items-center gap-2 px-3 py-2 text-[15px] font-bold text-foreground hover:bg-muted transition-colors"
              onClick={() => setOpen(false)}
              data-testid="nav-search-analytics"
            >
              <BarChart3 className="w-4 h-4 text-muted-foreground" />
              Search Analytics
            </Link>
          )}
          {settings?.isAdmin && (
            <Link
              href="/admin/crash-history"
              className="flex items-center gap-2 px-3 py-2 text-[15px] font-bold text-foreground hover:bg-muted transition-colors"
              onClick={() => setOpen(false)}
              data-testid="nav-crash-history"
            >
              <AlertTriangle className="w-4 h-4 text-muted-foreground" />
              Crash History
            </Link>
          )}
          {settings?.isAdmin && (
            <Link
              href="/admin/autosave-health"
              className="flex items-center gap-2 px-3 py-2 text-[15px] font-bold text-foreground hover:bg-muted transition-colors"
              onClick={() => setOpen(false)}
              data-testid="nav-autosave-health"
            >
              <Database className="w-4 h-4 text-muted-foreground" />
              Autosave Health
            </Link>
          )}
          <button
            onClick={() => signOut({ redirectUrl: "/" })}
            className="flex items-center gap-2 px-3 py-2 text-[15px] font-bold text-destructive hover:bg-destructive/10 transition-colors w-full text-left"
            data-testid="btn-sign-out"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
}

function ThemeToggle({ collapsed }: { collapsed: boolean }) {
  const { theme } = useUserPreferences();
  const queryClient = useQueryClient();
  const { mutate: updateSettings } = useUpdateSettings({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetSettingsQueryKey() });
      },
    },
  });

  const resolvedTheme =
    theme === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : theme;

  const isDark = resolvedTheme === "dark";

  const toggle = () => {
    updateSettings({ data: { theme: isDark ? "light" : "dark" } });
  };

  const label = isDark ? "Switch to Light Mode" : "Switch to Dark Mode";
  const Icon = isDark ? Sun : Moon;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          onClick={toggle}
          className={cn(
            "flex items-center rounded-md transition-colors text-foreground hover:bg-muted",
            collapsed
              ? "justify-center w-10 h-10 mx-auto mt-1"
              : "gap-3 px-3 py-2 w-full text-left mt-1 text-[15px] font-bold",
          )}
          aria-label={label}
          data-testid="btn-theme-toggle"
        >
          <Icon className="w-4 h-4 shrink-0" />
          <span
            className={cn(
              "overflow-hidden whitespace-nowrap transition-opacity",
              collapsed ? "opacity-0 duration-100 w-0" : "opacity-100 duration-150 delay-150",
            )}
          >
            {isDark ? "Light Mode" : "Dark Mode"}
          </span>
        </button>
      </TooltipTrigger>
      {collapsed && <TooltipContent side="right">{label}</TooltipContent>}
    </Tooltip>
  );
}

export function Layout({
  children,
  onHelpOpen,
  onHelpOpenToSection,
}: {
  children: React.ReactNode;
  onHelpOpen?: () => void;
  onHelpOpenToSection?: (section: SectionId) => void;
}) {
  const [location, navigate] = useLocation();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const {
    isDirty,
    setIsDirty,
    pendingHref,
    setPendingHref,
    guardDialogOpen,
    setGuardDialogOpen,
    surfaceLabel,
    runBeforeNavigate,
  } = useNavigationGuard();

  const handleGuardedNav = useCallback(
    (href: string, e: React.MouseEvent) => {
      if (isDirty) {
        e.preventDefault();
        setPendingHref(href);
        setGuardDialogOpen(true);
      } else {
        // Not dirty: let the Link navigate naturally, but first give any
        // registered surface (e.g. autosave) a chance to flush pending writes.
        runBeforeNavigate();
      }
    },
    [isDirty, setPendingHref, setGuardDialogOpen, runBeforeNavigate],
  );

  const confirmNavigation = useCallback(() => {
    const target = pendingHref;
    setIsDirty(false);
    setGuardDialogOpen(false);
    if (target === "__BACK__") {
      // popstate-confirm path: dirty cleared, the back-button intent now
      // proceeds without the guard re-arming.
      window.history.back();
    } else if (target) {
      navigate(target);
    }
  }, [setIsDirty, pendingHref, navigate, setGuardDialogOpen]);

  const cancelNavigation = useCallback(() => {
    setPendingHref(null);
    setGuardDialogOpen(false);
  }, [setPendingHref, setGuardDialogOpen]);

  // Browser back/forward guard. While dirty, intercept popstate by
  // re-pushing the user's current URL so they stay put, then surface the
  // same AlertDialog used for sidebar / command-palette navigation. We do
  // NOT pre-push a sentinel — that approach left orphan history entries
  // after confirmed navigations. Each captured back press pushes exactly
  // one entry, which is consumed by `history.back()` in confirmNavigation.
  useEffect(() => {
    if (!isDirty) return;
    const guardedPath = window.location.pathname + window.location.search + window.location.hash;
    const onPop = () => {
      window.history.pushState(null, "", guardedPath);
      setPendingHref("__BACK__");
      setGuardDialogOpen(true);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [isDirty, setPendingHref, setGuardDialogOpen]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
      if (e.key === "h" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onHelpOpen?.();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onHelpOpen]);

  const { collapsed, setCollapsed, collapsedGroups, setCollapsedGroups } = useSidebarState();

  // Suppress the width transition on the very first paint so the sidebar
  // never animates from the default width to the persisted collapsed width.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const toggleGroup = (href: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [href]: !prev[href] }));
  };

  const toggleCollapsed = () => {
    setCollapsed(!collapsed);
  };

  return (
    <div className="flex h-screen w-full bg-background text-foreground overflow-hidden">
      <TooltipProvider>
        <aside
          className={cn(
            "border-r border-border bg-card flex flex-col shrink-0 overflow-hidden",
            mounted && "transition-all duration-200",
            collapsed ? "w-14" : "w-64",
          )}
        >
          <div className="h-16 flex items-center border-b border-border shrink-0 px-2 gap-1">
            <Link
              href="/studio"
              onClick={(e) => handleGuardedNav("/studio", e)}
              className={cn(
                "flex items-center text-primary hover:opacity-80 transition-opacity flex-1 min-w-0",
                collapsed ? "justify-center" : "pl-2 gap-2",
              )}
              aria-label={collapsed ? "Go to Studio" : undefined}
            >
              <img
                src="/lyre-icon.png"
                alt="Lyric Loom"
                className="w-6 h-6 object-contain shrink-0"
              />
              <span
                className={cn(
                  "font-bold tracking-tight text-[19px] truncate transition-opacity",
                  collapsed ? "opacity-0 duration-100" : "opacity-100 duration-150 delay-150",
                )}
              >
                Lyric Loom
              </span>
            </Link>

            <button
              onClick={toggleCollapsed}
              className="flex items-center justify-center w-8 h-8 rounded-md hover:bg-muted transition-colors text-foreground shrink-0"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>

          <nav className="flex-1 py-6 px-2 space-y-1 overflow-y-auto">
            {navItems.map((item) => {
              const isActive = isNavItemActive(item, location);
              const isChild = isChildItem(navItems, item);
              const isParent = isParentItem(navItems, item);
              const groupCollapsed = isParent && !!collapsedGroups[item.href];
              // Independent items are always visible and visually indented like
              // children, but they are never hidden by a parent collapse toggle.
              const isIndented = isChild || !!item.independent;

              if (isChild && !collapsed) {
                const parentHref = getParentHref(navItems, item);
                if (parentHref && collapsedGroups[parentHref]) {
                  return null;
                }
              }

              return (
                <div key={item.href} className={cn(!collapsed && isIndented && "ml-3")}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="relative">
                        <Link
                          href={item.href}
                          onClick={(e) => {
                            handleGuardedNav(item.href, e);
                          }}
                          className={cn(
                            "flex items-center rounded-md transition-colors",
                            collapsed
                              ? "justify-center w-10 h-10 mx-auto"
                              : isIndented
                                ? "gap-3 pl-4 pr-3 py-2 text-[15px] font-bold"
                                : isParent
                                  ? "gap-3 pl-3 pr-8 py-2 text-[15px] font-bold"
                                  : "gap-3 px-3 py-2 text-[15px] font-bold",
                            isActive
                              ? "bg-primary/10 text-foreground"
                              : "text-foreground hover:bg-muted",
                          )}
                          data-testid={`nav-${item.label.toLowerCase().replace(/\s+/g, "-")}`}
                          aria-label={collapsed ? item.label : undefined}
                        >
                          <item.icon className={cn("w-4 h-4 shrink-0", item.iconClassName)} />
                          <span
                            className={cn(
                              "overflow-hidden whitespace-nowrap transition-opacity",
                              collapsed
                                ? "opacity-0 duration-100 w-0"
                                : "opacity-100 duration-150 delay-150",
                              isActive && "text-primary",
                            )}
                          >
                            {item.label}
                          </span>
                        </Link>
                        {isParent && !collapsed && (
                          <button
                            onClick={() => toggleGroup(item.href)}
                            className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded hover:bg-muted/80 transition-colors text-muted-foreground"
                            aria-label={
                              groupCollapsed ? `Expand ${item.label}` : `Collapse ${item.label}`
                            }
                          >
                            {groupCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </TooltipTrigger>
                    {collapsed && <TooltipContent side="right">{item.label}</TooltipContent>}
                  </Tooltip>
                </div>
              );
            })}

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={() => onHelpOpen?.()}
                  className={cn(
                    "relative flex items-center rounded-md transition-colors text-foreground hover:bg-muted",
                    collapsed
                      ? "justify-center w-10 h-10 mx-auto mt-1"
                      : "gap-3 px-3 py-2 w-full text-left mt-2 text-[15px] font-bold",
                  )}
                  data-testid="nav-help"
                  aria-label={collapsed ? "Help" : undefined}
                >
                  <span className="relative shrink-0">
                    <HelpCircle className="w-4 h-4" />
                  </span>
                  <span
                    className={cn(
                      "overflow-hidden whitespace-nowrap transition-opacity",
                      collapsed
                        ? "opacity-0 duration-100 w-0"
                        : "opacity-100 duration-150 delay-150",
                    )}
                  >
                    Help
                  </span>
                </button>
              </TooltipTrigger>
              {collapsed && <TooltipContent side="right">Help</TooltipContent>}
            </Tooltip>

            <ThemeToggle collapsed={collapsed} />
          </nav>

          <div className={cn("border-t border-border", collapsed ? "p-2" : "p-4")}>
            <IndexerProgressIndicator collapsed={collapsed} />
            <UserMenu collapsed={collapsed} />
          </div>
        </aside>
      </TooltipProvider>

      <main
        id="main-content"
        className="flex-1 flex flex-col min-w-0 overflow-hidden bg-background"
      >
        {children}
      </main>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onOpenHelp={onHelpOpenToSection}
      />

      <AlertDialog
        open={guardDialogOpen}
        onOpenChange={(open) => {
          if (!open) cancelNavigation();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unsaved changes</AlertDialogTitle>
            <AlertDialogDescription>
              You have unsaved changes in {surfaceLabel ?? "this page"}. If you leave now, your
              changes will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={cancelNavigation}>Stay on page</AlertDialogCancel>
            <AlertDialogAction onClick={confirmNavigation}>Leave anyway</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
