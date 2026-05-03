import React, { createContext, useContext, useState, useCallback, useRef } from "react";
import { useLocation } from "wouter";

interface NavigationGuardContextValue {
  isDirty: boolean;
  setIsDirty: (dirty: boolean) => void;
  pendingHref: string | null;
  setPendingHref: (href: string | null) => void;
  guardDialogOpen: boolean;
  setGuardDialogOpen: (open: boolean) => void;
  surfaceLabel: string | null;
  setSurfaceLabel: (label: string | null) => void;
  registerBeforeNavigate: (fn: () => void) => () => void;
  runBeforeNavigate: () => void;
}

const NavigationGuardContext = createContext<NavigationGuardContextValue>({
  isDirty: false,
  setIsDirty: () => {},
  pendingHref: null,
  setPendingHref: () => {},
  guardDialogOpen: false,
  setGuardDialogOpen: () => {},
  surfaceLabel: null,
  setSurfaceLabel: () => {},
  registerBeforeNavigate: () => () => {},
  runBeforeNavigate: () => {},
});

export function NavigationGuardProvider({ children }: { children: React.ReactNode }) {
  const [isDirty, setIsDirtyState] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [guardDialogOpen, setGuardDialogOpen] = useState(false);
  const [surfaceLabel, setSurfaceLabel] = useState<string | null>(null);
  const beforeNavigateFnsRef = useRef<Set<() => void>>(new Set());

  const setIsDirty = useCallback((dirty: boolean) => {
    setIsDirtyState(dirty);
    if (!dirty) {
      setPendingHref(null);
      setGuardDialogOpen(false);
    }
  }, []);

  const registerBeforeNavigate = useCallback((fn: () => void) => {
    beforeNavigateFnsRef.current.add(fn);
    return () => {
      beforeNavigateFnsRef.current.delete(fn);
    };
  }, []);

  const runBeforeNavigate = useCallback(() => {
    for (const fn of beforeNavigateFnsRef.current) {
      try {
        fn();
      } catch {
        /* swallow — a failing flush should not block navigation */
      }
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
        surfaceLabel,
        setSurfaceLabel,
        registerBeforeNavigate,
        runBeforeNavigate,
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
 * Layout); otherwise it runs any registered before-navigate flushes (e.g.
 * autosave) and routes immediately. Use this from any navigation surface —
 * sidebar links, command palette, in-page CTAs — so the guard applies
 * uniformly across the app.
 */
export function useGuardedNavigate(): (href: string) => void {
  const [, navigate] = useLocation();
  const { isDirty, setPendingHref, setGuardDialogOpen, runBeforeNavigate } = useNavigationGuard();
  return useCallback(
    (href: string) => {
      if (isDirty) {
        setPendingHref(href);
        setGuardDialogOpen(true);
      } else {
        runBeforeNavigate();
        navigate(href);
      }
    },
    [isDirty, navigate, setPendingHref, setGuardDialogOpen, runBeforeNavigate],
  );
}
