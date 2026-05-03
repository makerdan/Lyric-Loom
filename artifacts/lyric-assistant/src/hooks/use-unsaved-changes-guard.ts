import { useEffect } from "react";
import { useNavigationGuard } from "@/contexts/NavigationGuardContext";

/**
 * Wires a page's "dirty" flag into both the in-app NavigationGuardContext
 * (which drives the sidebar Save/Discard prompt) and the browser's
 * `beforeunload` event (tab close / refresh).
 *
 * Pages may also pass a `surfaceLabel` (e.g. "Studio Session", "Lyric Lens")
 * — Layout renders it inside the unsaved-changes AlertDialog so the prompt
 * names the actual page the user was editing instead of a hard-coded
 * "Settings". An optional `onBeforeNavigate` callback is invoked right
 * before any guarded navigation proceeds (after the user confirms or when
 * the page isn't dirty), giving autosave-driven pages a chance to flush
 * pending writes synchronously.
 *
 * The guard is automatically cleared when the dirty flag flips back to
 * false and on unmount, so navigating away after saving — or to a page
 * that doesn't track dirtiness — doesn't strand a stale flag.
 */
export function useUnsavedChangesGuard(
  dirty: boolean,
  surfaceLabel?: string,
  options?: { onBeforeNavigate?: () => void; suppressInAppGuard?: boolean },
): void {
  const { setIsDirty, setSurfaceLabel, registerBeforeNavigate } = useNavigationGuard();
  const suppressInAppGuard = options?.suppressInAppGuard ?? false;
  // The in-app sidebar / palette guard is suppressed when the page handles
  // its own pending edits (e.g. Studio with autosave on flushes silently),
  // but `beforeunload` is still wired below from the real `dirty` flag so
  // tab close / refresh keeps its safety net.
  const inAppDirty = suppressInAppGuard ? false : dirty;

  useEffect(() => {
    setIsDirty(inAppDirty);
  }, [inAppDirty, setIsDirty]);

  useEffect(() => {
    return () => {
      setIsDirty(false);
    };
  }, [setIsDirty]);

  useEffect(() => {
    if (!surfaceLabel) return;
    setSurfaceLabel(surfaceLabel);
    return () => setSurfaceLabel(null);
  }, [surfaceLabel, setSurfaceLabel]);

  const onBeforeNavigate = options?.onBeforeNavigate;
  useEffect(() => {
    if (!onBeforeNavigate) return;
    return registerBeforeNavigate(onBeforeNavigate);
  }, [onBeforeNavigate, registerBeforeNavigate]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
}
