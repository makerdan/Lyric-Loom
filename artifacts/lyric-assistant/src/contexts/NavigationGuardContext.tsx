import React, { createContext, useContext, useState, useCallback } from "react";

interface NavigationGuardContextValue {
  isDirty: boolean;
  setIsDirty: (dirty: boolean) => void;
  pendingHref: string | null;
  setPendingHref: (href: string | null) => void;
}

const NavigationGuardContext = createContext<NavigationGuardContextValue>({
  isDirty: false,
  setIsDirty: () => {},
  pendingHref: null,
  setPendingHref: () => {},
});

export function NavigationGuardProvider({ children }: { children: React.ReactNode }) {
  const [isDirty, setIsDirtyState] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  const setIsDirty = useCallback((dirty: boolean) => {
    setIsDirtyState(dirty);
    if (!dirty) {
      setPendingHref(null);
    }
  }, []);

  return (
    <NavigationGuardContext.Provider value={{ isDirty, setIsDirty, pendingHref, setPendingHref }}>
      {children}
    </NavigationGuardContext.Provider>
  );
}

export function useNavigationGuard() {
  return useContext(NavigationGuardContext);
}
