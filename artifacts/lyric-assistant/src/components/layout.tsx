import React, { useState, useRef, useEffect } from "react";
import { Link, useLocation } from "wouter";
import {
  MessageSquare,
  Library,
  BookOpen,
  Settings,
  LogOut,
  ChevronDown,
  HelpCircle,
} from "lucide-react";
import { useUser, useClerk } from "@clerk/react";
import { useGetSettings } from "@workspace/api-client-react";
import { cn } from "@/lib/utils";

function UserMenu() {
  const { user, isLoaded } = useUser();
  const { signOut } = useClerk();
  const { data: settings } = useGetSettings();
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

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 w-full px-2 py-2 rounded-md hover:bg-muted transition-colors text-left"
        aria-label="User menu"
      >
        {user?.imageUrl ? (
          <img
            src={user.imageUrl}
            alt={displayName}
            className="w-8 h-8 rounded-full border border-border shrink-0"
          />
        ) : (
          <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-xs font-mono border border-primary/30 shrink-0 text-primary">
            {initials}
          </div>
        )}
        <div className="flex flex-col flex-1 min-w-0">
          <span className="text-sm font-medium leading-none truncate">{displayName}</span>
          <span className="text-xs text-muted-foreground mt-1 truncate">Creator</span>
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
            className="flex items-center gap-2 px-3 py-2 text-sm text-foreground hover:bg-muted transition-colors"
            onClick={() => setOpen(false)}
            data-testid="nav-settings"
          >
            <Settings className="w-4 h-4 text-muted-foreground" />
            Settings
          </Link>
          <button
            onClick={() => signOut({ redirectUrl: "/" })}
            className="flex items-center gap-2 px-3 py-2 text-sm text-destructive hover:bg-destructive/10 transition-colors w-full text-left"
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

export function Layout({
  children,
  onHelpOpen,
}: {
  children: React.ReactNode;
  onHelpOpen?: () => void;
}) {
  const [location] = useLocation();

  const navItems = [
    { href: "/studio", label: "Studio Session", icon: MessageSquare, exact: true },
    { href: "/knowledge", label: "Knowledge Base", icon: Library },
    { href: "/terms", label: "Music Terms Database", icon: BookOpen },
  ];

  return (
    <div className="flex h-screen w-full bg-background text-foreground overflow-hidden">
      <aside className="w-64 border-r border-border bg-card flex flex-col shrink-0">
        <div className="h-16 flex items-center px-6 border-b border-border">
          <Link
            href="/studio"
            className="flex items-center gap-2 text-primary hover:opacity-80 transition-opacity"
          >
            <img src="/lyre-icon.png" alt="Lyric Loom" className="w-6 h-6 object-contain" />
            <span className="font-bold tracking-tight text-lg">Lyric Loom</span>
          </Link>
        </div>

        <nav className="flex-1 py-6 px-4 space-y-2 overflow-y-auto">
          <div className="text-xs font-mono text-muted-foreground uppercase tracking-wider mb-4 px-2">
            Workspace
          </div>
          {navItems.map((item) => {
            const isActive = item.exact ? location === item.href : location.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-md transition-colors text-sm font-medium",
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
                data-testid={`nav-${item.label.toLowerCase().replace(/\s+/g, "-")}`}
              >
                <item.icon className="w-4 h-4" />
                {item.label}
              </Link>
            );
          })}

          <button
            onClick={onHelpOpen}
            className="flex items-center gap-3 px-3 py-2 rounded-md transition-colors text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground w-full text-left mt-2"
            data-testid="nav-help"
          >
            <HelpCircle className="w-4 h-4" />
            Help
          </button>
        </nav>

        <div className="p-4 border-t border-border">
          <UserMenu />
        </div>
      </aside>

      <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-background">{children}</main>
    </div>
  );
}
