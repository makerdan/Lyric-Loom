import { useState, useEffect, useRef } from "react";
import { useUser } from "@clerk/react";

/**
 * Persists an array of bookmark objects to localStorage, keyed by the current
 * Clerk user ID so different accounts never share the same storage slot.
 *
 * @param storagePrefix  Prefix for the localStorage key (the user ID is
 *                       appended automatically, e.g. "lyric-loom-style-bookmarks-<id>").
 * @param serverEndpoint Optional URL for server-side sync (e.g. "/api/settings/bookmarks").
 *                       When provided the hook GETs the current bookmarks from the server
 *                       on mount (server wins over localStorage) and PUTs on every change
 *                       with an 800 ms debounce. localStorage remains the fast-read cache
 *                       while any request is in flight.
 *
 * Lifecycle contract:
 * - While the user is not yet identified (`user?.id` is undefined) no data is
 *   read from or written to localStorage or the server.
 * - On the first render after the user ID becomes known, the stored array is
 *   read and used to seed the state.  The save effect skips any render where
 *   `storageKey !== loadedKey` — this covers both the initial mount (before
 *   any key has been loaded) and the moment a user-switch fires the load
 *   effect, ensuring we never overwrite one user's data with another's
 *   in-memory state.
 * - Every subsequent state change is synchronously flushed to localStorage.
 * - When `serverEndpoint` is provided, server data replaces the localStorage
 *   seed once the GET resolves. Changes are debounced and sent via PUT.
 */
export function usePersistedBookmarks<T extends { id: number }>(
  storagePrefix: string,
  serverEndpoint?: string,
): [T[], React.Dispatch<React.SetStateAction<T[]>>] {
  const { user } = useUser();
  const storageKey = user?.id ? `${storagePrefix}-${user.id}` : null;

  const [bookmarked, setBookmarked] = useState<T[]>([]);

  /**
   * Always reflects the latest `bookmarked` value synchronously (updated at
   * render time, not inside an effect). Used in async callbacks where the
   * closure would otherwise capture a stale initial value.
   */
  const bookmarkedRef = useRef<T[]>(bookmarked);
  bookmarkedRef.current = bookmarked;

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

  /**
   * Tracks the last bookmarks array that was received from or sent to the
   * server.  `null` means the server has not yet responded, which prevents
   * the initial localStorage data (or any changes made before the GET
   * resolves) from being written back to the server unnecessarily.
   */
  const lastServerStateRef = useRef<T[] | null>(null);

  /** Timer handle for the debounced server PUT. */
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── localStorage load ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!storageKey) return;

    try {
      const raw = localStorage.getItem(storageKey);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      setBookmarked(Array.isArray(parsed) ? (parsed as T[]) : []);
    } catch {
      setBookmarked([]);
    }

    // Reset server tracker whenever the user/key changes.
    lastServerStateRef.current = null;

    // Batch with the setBookmarked above so both commit in the same render.
    setLoadedKey(storageKey);
  }, [storageKey]);

  // ── Server load (GET on mount) ─────────────────────────────────────────────
  useEffect(() => {
    if (!serverEndpoint || !storageKey) return;

    let cancelled = false;

    fetch(serverEndpoint)
      .then((r) => {
        // Throw on non-OK so the .catch() handler runs and the locally cached
        // data is preserved — a 500 or 401 must never wipe the user's bookmarks.
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<{ bookmarks: T[] }>;
      })
      .then((data) => {
        if (cancelled) return;

        const items: T[] = Array.isArray(data?.bookmarks) ? data!.bookmarks : [];

        // Update the ref BEFORE calling setBookmarked so the write effect
        // sees the matching value and skips the redundant PUT.
        lastServerStateRef.current = items;
        setBookmarked(items);

        try {
          localStorage.setItem(storageKey, JSON.stringify(items));
        } catch {
          // Ignore storage errors.
        }
      })
      .catch(() => {
        if (!cancelled) {
          // Server unreachable or non-OK; keep the localStorage data already in
          // state.  Read `bookmarkedRef.current` (not a stale closure value)
          // so the baseline reflects the localStorage-seeded state at the time
          // the async failure resolves — including a clear-all that produces []
          // will be correctly detected as a change and trigger a PUT.
          lastServerStateRef.current = bookmarkedRef.current;
        }
      });

    return () => {
      cancelled = true;
    };
  }, [serverEndpoint, storageKey]);

  // ── localStorage write ─────────────────────────────────────────────────────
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

  // ── Server write (debounced PUT on change) ─────────────────────────────────
  useEffect(() => {
    if (!serverEndpoint || !storageKey || storageKey !== loadedKey) return;

    // Wait until the server GET has resolved so we don't echo the server's own
    // data back to it immediately after mount.
    if (lastServerStateRef.current === null) return;

    // Skip if nothing has actually changed from the server's perspective.
    if (JSON.stringify(lastServerStateRef.current) === JSON.stringify(bookmarked)) return;

    if (debounceRef.current) clearTimeout(debounceRef.current);

    // Capture the current value so the timeout closure always sends the state
    // that triggered this particular effect run.
    const snapshot = bookmarked;

    debounceRef.current = setTimeout(() => {
      lastServerStateRef.current = snapshot;

      fetch(serverEndpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookmarks: snapshot }),
      }).catch(() => {
        // Network failure; the next user change will retry since
        // lastServerStateRef is already updated to `snapshot`.
      });
    }, 800);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [bookmarked, serverEndpoint, storageKey, loadedKey]);

  return [bookmarked, setBookmarked];
}
