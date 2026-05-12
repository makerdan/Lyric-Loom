import { useState, useEffect } from "react";
import { useUser } from "@clerk/react";

/**
 * Persists an array of bookmark objects to localStorage, keyed by the current
 * Clerk user ID so different accounts never share the same storage slot.
 *
 * @param storagePrefix  Prefix for the localStorage key (the user ID is
 *                       appended automatically, e.g. "lyric-loom-style-bookmarks-<id>").
 *
 * Lifecycle contract:
 * - While the user is not yet identified (`user?.id` is undefined) no data is
 *   read from or written to localStorage.
 * - On the first render after the user ID becomes known the stored array is
 *   read and used to seed the state.  The save effect is deliberately skipped
 *   on that first render so we never overwrite persisted data with the empty
 *   initial state.
 * - Every subsequent state change is synchronously flushed to localStorage.
 */
export function usePersistedBookmarks<T extends { id: number }>(
  storagePrefix: string,
): [T[], React.Dispatch<React.SetStateAction<T[]>>] {
  const { user } = useUser();
  const storageKey = user?.id ? `${storagePrefix}-${user.id}` : null;

  const [bookmarked, setBookmarked] = useState<T[]>([]);

  /**
   * `bookmarksLoaded` starts false and flips to true (in the same React batch
   * as the setBookmarked call) once we have seeded from localStorage.  The
   * save effect checks this flag so it never writes the empty initial state
   * back to storage before the load completes.
   */
  const [bookmarksLoaded, setBookmarksLoaded] = useState(false);

  useEffect(() => {
    if (!storageKey) return;

    try {
      const raw = localStorage.getItem(storageKey);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      setBookmarked(Array.isArray(parsed) ? (parsed as T[]) : []);
    } catch {
      setBookmarked([]);
    }

    setBookmarksLoaded(true);
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey || !bookmarksLoaded) return;

    try {
      localStorage.setItem(storageKey, JSON.stringify(bookmarked));
    } catch {
      // Ignore storage errors (quota exceeded, private browsing restrictions).
    }
  }, [bookmarked, storageKey, bookmarksLoaded]);

  return [bookmarked, setBookmarked];
}
