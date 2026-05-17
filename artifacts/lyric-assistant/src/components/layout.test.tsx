/**
 * Tests for the Layout component — admin nav visibility.
 *
 * Verified behaviours:
 *  1. The /admin sidebar nav item renders when isAdmin=true.
 *  2. The /admin sidebar nav item is absent when isAdmin=false.
 *  3. The user-menu "Admin Dashboard" link renders (after menu open) when isAdmin=true.
 *  4. The user-menu "Admin Dashboard" link is absent (after menu open) when isAdmin=false.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";

/* ------------------------------------------------------------------ */
/* Hoisted mutable flag — lets each test control isAdmin at render time */
/* ------------------------------------------------------------------ */

const { adminFlag } = vi.hoisted(() => ({ adminFlag: { value: false } }));

/* ------------------------------------------------------------------ */
/* Module mocks (must be declared before any static import that        */
/* transitively pulls them in)                                          */
/* ------------------------------------------------------------------ */

vi.mock("@workspace/api-client-react", () => ({
  useGetSettings: () => ({
    data: { isAdmin: adminFlag.value, displayName: "Test User" },
  }),
  useUpdateSettings: () => ({ mutate: vi.fn() }),
  getGetSettingsQueryKey: () => ["settings"],
}));

vi.mock("@clerk/react", () => ({
  useUser: () => ({
    user: {
      fullName: "Test User",
      username: "testuser",
      imageUrl: null,
      primaryEmailAddress: null,
    },
    isLoaded: true,
  }),
  useClerk: () => ({ signOut: vi.fn() }),
}));

vi.mock("wouter", () => ({
  useLocation: () => ["/studio", vi.fn()],
  Link: ({
    href,
    children,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({ profileImage: null, theme: "dark" }),
}));

vi.mock("@/contexts/NavigationGuardContext", () => ({
  useNavigationGuard: () => ({
    isDirty: false,
    setIsDirty: vi.fn(),
    pendingHref: null,
    setPendingHref: vi.fn(),
    guardDialogOpen: false,
    setGuardDialogOpen: vi.fn(),
    surfaceLabel: null,
    runBeforeNavigate: vi.fn(),
  }),
}));

vi.mock("@/contexts/SidebarStateContext", () => ({
  useSidebarState: () => ({
    collapsed: false,
    setCollapsed: vi.fn(),
    collapsedGroups: {},
    setCollapsedGroups: vi.fn(),
  }),
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

vi.mock("@/components/command-palette", () => ({
  CommandPalette: () => null,
}));

vi.mock("@/components/indexer-progress-indicator", () => ({
  IndexerProgressIndicator: () => null,
}));

vi.mock("@/components/ui/tooltip", () => ({
  TooltipProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipContent: () => null,
}));

vi.mock("@/components/ui/badge", () => ({
  Badge: ({ children, ...rest }: React.HTMLAttributes<HTMLSpanElement>) => (
    <span {...rest}>{children}</span>
  ),
}));

vi.mock("@/components/ui/alert-dialog", () => ({
  AlertDialog: ({ children, open }: { children: React.ReactNode; open: boolean }) =>
    open ? <div>{children}</div> : null,
  AlertDialogContent: ({ children }: { children: React.ReactNode }) => (
    <div role="alertdialog">{children}</div>
  ),
  AlertDialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  AlertDialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  AlertDialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AlertDialogAction: ({
    children,
    onClick,
  }: {
    children: React.ReactNode;
    onClick?: React.MouseEventHandler;
  }) => <button onClick={onClick}>{children}</button>,
  AlertDialogCancel: ({
    children,
    onClick,
  }: {
    children: React.ReactNode;
    onClick?: React.MouseEventHandler;
  }) => <button onClick={onClick}>{children}</button>,
}));

/* ------------------------------------------------------------------ */
/* Import component after all mocks are in place                        */
/* ------------------------------------------------------------------ */

import { Layout } from "./layout";

/* ------------------------------------------------------------------ */
/* Environment stubs                                                    */
/* ------------------------------------------------------------------ */

// ThemeToggle calls window.matchMedia when theme="system"; stub it so
// tests don't throw even if the code path is reached.
Object.defineProperty(window, "matchMedia", {
  writable: true,
  configurable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

function renderLayout() {
  return render(<Layout>{null}</Layout>);
}

/* ------------------------------------------------------------------ */
/* Suite                                                                */
/* ------------------------------------------------------------------ */

describe("Layout — admin nav visibility", () => {
  beforeEach(() => {
    adminFlag.value = false;
  });

  /* ---- Sidebar nav item ------------------------------------------- */

  it("shows the Admin Dashboard nav item in the sidebar when isAdmin=true", () => {
    adminFlag.value = true;
    renderLayout();
    expect(screen.getByTestId("nav-admin-dashboard")).toBeInTheDocument();
  });

  it("hides the Admin Dashboard nav item from the sidebar when isAdmin=false", () => {
    renderLayout();
    expect(screen.queryByTestId("nav-admin-dashboard")).not.toBeInTheDocument();
  });

  /* ---- User menu -------------------------------------------------- */

  it("shows the Admin Dashboard link in the user menu when isAdmin=true", () => {
    adminFlag.value = true;
    renderLayout();
    fireEvent.click(screen.getByRole("button", { name: /user menu/i }));
    expect(screen.getByTestId("nav-admin")).toBeInTheDocument();
  });

  it("hides the Admin Dashboard link from the user menu when isAdmin=false", () => {
    renderLayout();
    fireEvent.click(screen.getByRole("button", { name: /user menu/i }));
    expect(screen.queryByTestId("nav-admin")).not.toBeInTheDocument();
  });
});
