import React, { createContext, useContext, useState, useCallback } from "react";
import { useLocation } from "wouter";

interface NavigationGuardContextValue {
  isDirty: boolean;
  setIsDirty: (dirty: boolean) => void;
  pendingHref: string | null;
  setPendingHref: (href: string | null) => void;
  guardDialogOpen: boolean;
  setGuardDialogOpen: (open: boolean) => void;
}

const NavigationGuardContext = createContext<NavigationGuardContextValue>({
  isDirty: false,
  setIsDirty: () => {},
  pendingHref: null,
  setPendingHref: () => {},
  guardDialogOpen: false,
  setGuardDialogOpen: () => {},
});

export function NavigationGuardProvider({ children }: { children: React.ReactNode }) {
  const [isDirty, setIsDirtyState] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [guardDialogOpen, setGuardDialogOpen] = useState(false);

  const setIsDirty = useCallback((dirty: boolean) => {
    setIsDirtyState(dirty);
    if (!dirty) {
      setPendingHref(null);
      setGuardDialogOpen(false);
    }
  }, []);

  return (
    <NavigationGuardContext.Provider
      value={{
        isDirty,
        setIsDirty,
        pendingHref,
        setPendingHref,
        guardDialogOpen,
        setGuardDialogOpen,
      }}
    >
      {children}
    </NavigationGuardContext.Provider>
  );
}

export function useNavigationGuard() {
  return useContext(NavigationGuardContext);
}

/**
 * Returns a navigate-with-guard function. When the page is dirty it parks the
 * intended `href` and opens the shared confirmation dialog (rendered by
 * Layout); otherwise it routes immediately. Use this from any navigation
 * surface — sidebar links, command palette, in-page CTAs — so the guard
 * applies uniformly across the app.
 */
export function useGuardedNavigate(): (href: string) => void {
  const [, navigate] = useLocation();
  const { isDirty, setPendingHref, setGuardDialogOpen } = useNavigationGuard();
  return useCallback(
    (href: string) => {
      if (isDirty) {
        setPendingHref(href);
        setGuardDialogOpen(true);
      } else {
        navigate(href);
      }
    },
    [isDirty, navigate, setPendingHref, setGuardDialogOpen],
  );
}
