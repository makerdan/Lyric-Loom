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
 * - If a PUT fails (network error or non-OK response) the hook sets
 *   `pendingSync` to true and retries automatically once the browser fires
 *   the "online" event, so bookmarks added while offline are never lost
 *   silently. `pendingSync` clears once the retry succeeds.
 */
export function usePersistedBookmarks<T extends { id: number }>(
  storagePrefix: string,
  serverEndpoint?: string,
): [T[], React.Dispatch<React.SetStateAction<T[]>>, boolean] {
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
   *
   * Critically, this ref is only updated AFTER a successful PUT (not before),
   * so a failed PUT leaves it pointing at the actual server state. The next
   * render will detect a diff and re-queue a retry, and the "online" event
   * listener will also replay the pending snapshot automatically.
   */
  const lastServerStateRef = useRef<T[] | null>(null);

  /**
   * Holds the snapshot that failed to reach the server so the "online"
   * event handler can replay it without waiting for the user to make a
   * new change. Null when no retry is pending.
   */
  const pendingSnapshotRef = useRef<T[] | null>(null);

  /** Timer handle for the debounced server PUT. */
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * True while a PUT has failed and hasn't yet been confirmed by the server.
   * Consumers can render a subtle "pending sync" indicator.
   */
  const [pendingSync, setPendingSync] = useState(false);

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
    pendingSnapshotRef.current = null;
    setPendingSync(false);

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
      fetch(serverEndpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookmarks: snapshot }),
      })
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          // Only update the server baseline after a confirmed success so that
          // a failure leaves lastServerStateRef pointing at the real server
          // state — the next user change (or the "online" retry below) will
          // then detect the diff and re-queue a PUT automatically.
          lastServerStateRef.current = snapshot;
          pendingSnapshotRef.current = null;
          setPendingSync(false);
        })
        .catch(() => {
          // PUT failed (offline, server error, etc.).  Record the snapshot so
          // the "online" event handler can replay it, and surface the flag so
          // the UI can show a subtle indicator.
          pendingSnapshotRef.current = snapshot;
          setPendingSync(true);
          // lastServerStateRef.current intentionally NOT updated here — it
          // keeps pointing at the actual server state so that any future
          // bookmarks change will re-detect the diff and queue another PUT.
        });
    }, 800);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [bookmarked, serverEndpoint, storageKey, loadedKey]);

  // ── Flush on page hide / unload ───────────────────────────────────────────
  // If the tab is closed or navigated away while the 800 ms debounce is still
  // running, the scheduled PUT will never fire.  This effect catches that
  // window by listening to `visibilitychange` (hidden) and `beforeunload`.
  // Both handlers call the same `flush` function which:
  //   1. Cancels any pending debounce timer and promotes the current in-memory
  //      bookmarks to `pendingSnapshotRef` if they differ from the server's
  //      last-known state.
  //   2. Calls `navigator.sendBeacon` with whatever snapshot is pending — the
  //      browser queues the request so it survives tab closure.
  // We intentionally do NOT clear `pendingSnapshotRef` here because we can't
  // know whether the beacon was accepted; the "online" retry on the next
  // session start will confirm success and clear it then.
  useEffect(() => {
    if (!serverEndpoint) return;

    const flush = () => {
      // If the debounce timer is still running, cancel it and decide whether
      // the current in-memory state needs to be sent at all.
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;

        if (lastServerStateRef.current !== null) {
          const current = bookmarkedRef.current;
          if (JSON.stringify(lastServerStateRef.current) !== JSON.stringify(current)) {
            // Promote to pending so the beacon below picks it up.
            pendingSnapshotRef.current = current;
          }
        }
      }

      const snapshot = pendingSnapshotRef.current;
      if (snapshot === null) return;

      // `keepalive: true` tells the browser to complete the request even after
      // the page is unloaded — equivalent to sendBeacon but supports PUT and
      // arbitrary headers. The promise is intentionally not awaited; the
      // browser queues the write and we cannot read the response at unload
      // time anyway.
      fetch(serverEndpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookmarks: snapshot }),
        keepalive: true,
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") flush();
    };

    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [serverEndpoint]);

  // ── Auto-retry on reconnect ────────────────────────────────────────────────
  useEffect(() => {
    if (!serverEndpoint) return;

    const handleOnline = () => {
      const snapshot = pendingSnapshotRef.current;
      if (snapshot === null) return;

      fetch(serverEndpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookmarks: snapshot }),
      })
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          lastServerStateRef.current = snapshot;
          pendingSnapshotRef.current = null;
          setPendingSync(false);
        })
        .catch(() => {
          // Still unreachable; keep pendingSnapshotRef set so the next
          // "online" event will try again.
        });
    };

    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [serverEndpoint]);

  return [bookmarked, setBookmarked, pendingSync];
}
