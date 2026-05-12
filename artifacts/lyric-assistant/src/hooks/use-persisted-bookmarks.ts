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
 * - On the first render after the user ID becomes known, the stored array is
 *   read and used to seed the state.  The save effect skips any render where
 *   `storageKey !== loadedKey` — this covers both the initial mount (before
 *   any key has been loaded) and the moment a user-switch fires the load
 *   effect, ensuring we never overwrite one user's data with another's
 *   in-memory state.
 * - Every subsequent state change is synchronously flushed to localStorage.
 */
export function usePersistedBookmarks<T extends { id: number }>(
  storagePrefix: string,
): [T[], React.Dispatch<React.SetStateAction<T[]>>] {
  const { user } = useUser();
  const storageKey = user?.id ? `${storagePrefix}-${user.id}` : null;

  const [bookmarked, setBookmarked] = useState<T[]>([]);

  /**
   * Tracks which storage key the current in-memory `bookmarked` array was
   * loaded from.  The save effect only writes when `loadedKey === storageKey`
   * so that:
   *  1. We never write the empty initial state before seeding (initial mount).
   *  2. We never write stale in-memory bookmarks to a newly-active key during
   *     an account switch — because on the render that triggers the key change,
   *     `loadedKey` still holds the OLD key value and `storageKey` is the NEW
   *     key, so `storageKey !== loadedKey` and the save is skipped.  The next
   *     render (after the load effect's batched setState calls complete) has
   *     both values equal and persists the freshly-seeded data.
   */
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!storageKey) return;

    try {
      const raw = localStorage.getItem(storageKey);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      setBookmarked(Array.isArray(parsed) ? (parsed as T[]) : []);
    } catch {
      setBookmarked([]);
    }

    // Batch with the setBookmarked above so both commit in the same render.
    setLoadedKey(storageKey);
  }, [storageKey]);

  useEffect(() => {
    // Guard 1: no user identified yet.
    // Guard 2: storageKey changed but the load effect hasn't completed yet
    //          (loadedKey still points to the previous key or null).
    if (!storageKey || storageKey !== loadedKey) return;

    try {
      localStorage.setItem(storageKey, JSON.stringify(bookmarked));
    } catch {
      // Ignore storage errors (quota exceeded, private browsing restrictions).
    }
  }, [bookmarked, storageKey, loadedKey]);

  return [bookmarked, setBookmarked];
}
