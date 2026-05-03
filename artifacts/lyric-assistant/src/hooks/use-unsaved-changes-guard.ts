import { useEffect } from "react";
import { useNavigationGuard } from "@/contexts/NavigationGuardContext";

/**
 * Wires a page's "dirty" flag into both the in-app NavigationGuardContext
 * (which drives the sidebar Save/Discard prompt) and the browser's
 * `beforeunload` event (tab close / refresh).
 *
 * The guard is automatically cleared when the dirty flag flips back to
 * false and on unmount, so navigating away after saving — or to a page
 * that doesn't track dirtiness — doesn't strand a stale flag.
 */
export function useUnsavedChangesGuard(dirty: boolean): void {
  const { setIsDirty } = useNavigationGuard();

  useEffect(() => {
    setIsDirty(dirty);
  }, [dirty, setIsDirty]);

  useEffect(() => {
    return () => {
      setIsDirty(false);
    };
  }, [setIsDirty]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
}
