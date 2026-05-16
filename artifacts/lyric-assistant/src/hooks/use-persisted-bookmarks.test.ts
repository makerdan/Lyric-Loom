import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { usePersistedBookmarks } from "./use-persisted-bookmarks";

// ---------------------------------------------------------------------------
// fetch stub helpers — used only inside the "server sync" describe block
// ---------------------------------------------------------------------------
function makeFetchOk(bookmarks: unknown[]) {
  return vi.fn(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ bookmarks }),
    } as Response),
  );
}

function makeFetchError(status = 500) {
  return vi.fn(() =>
    Promise.resolve({
      ok: false,
      status,
    } as Response),
  );
}

function makeFetchNetworkError() {
  return vi.fn(() => Promise.reject(new Error("Network error")));
}

const USER_ID = "user-abc123";
const PREFIX = "test-bookmarks";
const STORAGE_KEY = `${PREFIX}-${USER_ID}`;

vi.mock("@clerk/react", () => ({
  useUser: vi.fn(() => ({ user: { id: USER_ID }, isLoaded: true, isSignedIn: true })),
}));

import { useUser } from "@clerk/react";

type Bookmark = { id: number; keyword: string };

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.mocked(useUser).mockReset();
  vi.mocked(useUser).mockReturnValue({
    user: { id: USER_ID },
    isLoaded: true,
    isSignedIn: true,
  } as ReturnType<typeof useUser>);
});

describe("usePersistedBookmarks", () => {
  describe("initial mount — no stored data", () => {
    it("starts with an empty array when localStorage has no entry", async () => {
      const { result } = renderHook(() => usePersistedBookmarks<Bookmark>(PREFIX));
      await act(async () => {});
      expect(result.current[0]).toEqual([]);
    });

    it("writes an empty array to localStorage after initial seeding", async () => {
      renderHook(() => usePersistedBookmarks<Bookmark>(PREFIX));
      await act(async () => {});
      expect(localStorage.getItem(STORAGE_KEY)).toBe("[]");
    });
  });

  describe("initial mount — pre-existing stored data", () => {
    it("seeds the bookmark list from localStorage on mount", async () => {
      const stored: Bookmark[] = [
        { id: 1, keyword: "Pop" },
        { id: 2, keyword: "Jazz" },
      ];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));

      const { result } = renderHook(() => usePersistedBookmarks<Bookmark>(PREFIX));
      await act(async () => {});

      expect(result.current[0]).toEqual(stored);
    });

    it("does not clobber stored bookmarks with the empty initial state", async () => {
      const stored: Bookmark[] = [{ id: 3, keyword: "Rock" }];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));

      renderHook(() => usePersistedBookmarks<Bookmark>(PREFIX));
      await act(async () => {});

      const persisted = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
      expect(persisted).toEqual(stored);
    });

    it("recovers gracefully from malformed JSON and starts with an empty list", async () => {
      localStorage.setItem(STORAGE_KEY, "{ invalid json [[[");

      const { result } = renderHook(() => usePersistedBookmarks<Bookmark>(PREFIX));
      await act(async () => {});

      expect(result.current[0]).toEqual([]);
    });
  });

  describe("adding bookmarks", () => {
    it("persists a newly added bookmark to localStorage", async () => {
      const { result } = renderHook(() => usePersistedBookmarks<Bookmark>(PREFIX));
      await act(async () => {});

      await act(async () => {
        result.current[1]([{ id: 5, keyword: "Blues" }]);
      });

      const persisted: Bookmark[] = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
      expect(persisted).toEqual([{ id: 5, keyword: "Blues" }]);
    });

    it("appends additional bookmarks and persists all of them", async () => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([{ id: 1, keyword: "Pop" }]));

      const { result } = renderHook(() => usePersistedBookmarks<Bookmark>(PREFIX));
      await act(async () => {});

      await act(async () => {
        result.current[1]((prev) => [...prev, { id: 2, keyword: "Soul" }]);
      });

      const persisted: Bookmark[] = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
      expect(persisted).toEqual([
        { id: 1, keyword: "Pop" },
        { id: 2, keyword: "Soul" },
      ]);
    });
  });

  describe("removing bookmarks", () => {
    it("persists the list after a bookmark is removed", async () => {
      const stored: Bookmark[] = [
        { id: 1, keyword: "Pop" },
        { id: 2, keyword: "Jazz" },
      ];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));

      const { result } = renderHook(() => usePersistedBookmarks<Bookmark>(PREFIX));
      await act(async () => {});

      await act(async () => {
        result.current[1]((prev) => prev.filter((b) => b.id !== 1));
      });

      const persisted: Bookmark[] = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
      expect(persisted).toEqual([{ id: 2, keyword: "Jazz" }]);
    });

    it("writes an empty array to localStorage when all bookmarks are removed", async () => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([{ id: 1, keyword: "Pop" }]));

      const { result } = renderHook(() => usePersistedBookmarks<Bookmark>(PREFIX));
      await act(async () => {});

      await act(async () => {
        result.current[1]([]);
      });

      expect(localStorage.getItem(STORAGE_KEY)).toBe("[]");
    });
  });

  describe("user isolation", () => {
    it("reads nothing from localStorage while the user is not yet identified", async () => {
      localStorage.setItem(
        `${PREFIX}-some-other-user`,
        JSON.stringify([{ id: 1, keyword: "Pop" }]),
      );

      vi.mocked(useUser).mockReturnValue({
        user: null,
        isLoaded: false,
        isSignedIn: false,
      } as ReturnType<typeof useUser>);

      const { result } = renderHook(() => usePersistedBookmarks<Bookmark>(PREFIX));
      await act(async () => {});

      expect(result.current[0]).toEqual([]);
    });

    it("does not write to localStorage while the user is not identified", async () => {
      vi.mocked(useUser).mockReturnValue({
        user: null,
        isLoaded: false,
        isSignedIn: false,
      } as ReturnType<typeof useUser>);

      renderHook(() => usePersistedBookmarks<Bookmark>(PREFIX));
      await act(async () => {});

      expect(localStorage.length).toBe(0);
    });

    it("uses different storage keys for different user IDs", async () => {
      const USER_A_KEY = `${PREFIX}-user-aaa`;
      const USER_B_KEY = `${PREFIX}-user-bbb`;

      localStorage.setItem(USER_A_KEY, JSON.stringify([{ id: 1, keyword: "Pop" }]));
      localStorage.setItem(USER_B_KEY, JSON.stringify([{ id: 2, keyword: "Jazz" }]));

      vi.mocked(useUser).mockReturnValue({
        user: { id: "user-aaa" },
        isLoaded: true,
        isSignedIn: true,
      } as ReturnType<typeof useUser>);

      const { result: resultA } = renderHook(() => usePersistedBookmarks<Bookmark>(PREFIX));
      await act(async () => {});
      expect(resultA.current[0]).toEqual([{ id: 1, keyword: "Pop" }]);

      vi.mocked(useUser).mockReturnValue({
        user: { id: "user-bbb" },
        isLoaded: true,
        isSignedIn: true,
      } as ReturnType<typeof useUser>);

      const { result: resultB } = renderHook(() => usePersistedBookmarks<Bookmark>(PREFIX));
      await act(async () => {});
      expect(resultB.current[0]).toEqual([{ id: 2, keyword: "Jazz" }]);
    });

    it("does not clobber the new user's data when the user ID changes mid-session", async () => {
      // User A has bookmarks saved in localStorage.
      const USER_A_KEY = `${PREFIX}-user-switch-aaa`;
      const USER_B_KEY = `${PREFIX}-user-switch-bbb`;

      const userABookmarks: Bookmark[] = [{ id: 10, keyword: "Rock" }];
      const userBBookmarks: Bookmark[] = [{ id: 20, keyword: "Soul" }];
      localStorage.setItem(USER_A_KEY, JSON.stringify(userABookmarks));
      localStorage.setItem(USER_B_KEY, JSON.stringify(userBBookmarks));

      // Mount as user A.
      vi.mocked(useUser).mockReturnValue({
        user: { id: "user-switch-aaa" },
        isLoaded: true,
        isSignedIn: true,
      } as ReturnType<typeof useUser>);

      const { rerender } = renderHook(() => usePersistedBookmarks<Bookmark>(PREFIX));
      await act(async () => {});

      // Switch to user B within the same mounted hook instance.
      vi.mocked(useUser).mockReturnValue({
        user: { id: "user-switch-bbb" },
        isLoaded: true,
        isSignedIn: true,
      } as ReturnType<typeof useUser>);

      await act(async () => {
        rerender();
      });

      // User B's localStorage slot must still contain user B's bookmarks —
      // not user A's in-memory data that was active at the moment of the switch.
      const storedB: Bookmark[] = JSON.parse(localStorage.getItem(USER_B_KEY)!);
      expect(storedB).toEqual(userBBookmarks);
    });
  });
});

// ---------------------------------------------------------------------------
// Server-sync behaviour (serverEndpoint provided)
// ---------------------------------------------------------------------------
const SERVER_ENDPOINT = "/api/settings/bookmarks";
const SERVER_PREFIX = "server-sync-bookmarks";
const SERVER_KEY = `${SERVER_PREFIX}-${USER_ID}`;

describe("usePersistedBookmarks — server sync", () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    originalFetch = globalThis.fetch;
    vi.mocked(useUser).mockReturnValue({
      user: { id: USER_ID },
      isLoaded: true,
      isSignedIn: true,
    } as ReturnType<typeof useUser>);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.mocked(useUser).mockReset();
    vi.mocked(useUser).mockReturnValue({
      user: { id: USER_ID },
      isLoaded: true,
      isSignedIn: true,
    } as ReturnType<typeof useUser>);
  });

  it("replaces localStorage data with server data on a successful GET", async () => {
    const localData: Bookmark[] = [{ id: 1, keyword: "Pop" }];
    const serverData: Bookmark[] = [{ id: 2, keyword: "Jazz" }];

    localStorage.setItem(SERVER_KEY, JSON.stringify(localData));
    globalThis.fetch = makeFetchOk(serverData) as unknown as typeof fetch;

    const { result } = renderHook(() =>
      usePersistedBookmarks<Bookmark>(SERVER_PREFIX, SERVER_ENDPOINT),
    );
    await act(async () => {});

    expect(result.current[0]).toEqual(serverData);
    expect(JSON.parse(localStorage.getItem(SERVER_KEY)!)).toEqual(serverData);
  });

  it("preserves localStorage data when the server returns a non-OK status", async () => {
    const localData: Bookmark[] = [{ id: 5, keyword: "Blues" }];
    localStorage.setItem(SERVER_KEY, JSON.stringify(localData));
    globalThis.fetch = makeFetchError(500) as unknown as typeof fetch;

    const { result } = renderHook(() =>
      usePersistedBookmarks<Bookmark>(SERVER_PREFIX, SERVER_ENDPOINT),
    );
    await act(async () => {});

    // State must still reflect the local cache — not wiped to []
    expect(result.current[0]).toEqual(localData);
    expect(JSON.parse(localStorage.getItem(SERVER_KEY)!)).toEqual(localData);
  });

  it("preserves localStorage data when the server fetch rejects (network error)", async () => {
    const localData: Bookmark[] = [{ id: 7, keyword: "Soul" }];
    localStorage.setItem(SERVER_KEY, JSON.stringify(localData));
    globalThis.fetch = makeFetchNetworkError() as unknown as typeof fetch;

    const { result } = renderHook(() =>
      usePersistedBookmarks<Bookmark>(SERVER_PREFIX, SERVER_ENDPOINT),
    );
    await act(async () => {});

    expect(result.current[0]).toEqual(localData);
    expect(JSON.parse(localStorage.getItem(SERVER_KEY)!)).toEqual(localData);
  });

  it("sends a PUT to the server after the user changes bookmarks post-sync", async () => {
    vi.useFakeTimers();

    const serverData: Bookmark[] = [{ id: 1, keyword: "Pop" }];
    const putMock = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response),
    );

    // First call (GET) returns server data; subsequent calls (PUT) use putMock.
    let callCount = 0;
    globalThis.fetch = vi.fn((url: string, opts?: RequestInit) => {
      callCount++;
      if (callCount === 1) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ bookmarks: serverData }),
        } as Response);
      }
      return putMock(url, opts);
    }) as unknown as typeof fetch;

    const { result } = renderHook(() =>
      usePersistedBookmarks<Bookmark>(SERVER_PREFIX, SERVER_ENDPOINT),
    );

    // Let the GET resolve (fake timers: run micro-tasks manually)
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Add a bookmark after server GET resolves
    await act(async () => {
      result.current[1]((prev) => [...prev, { id: 2, keyword: "Jazz" }]);
    });

    // Advance past the 800ms debounce and flush the resulting fetch
    await act(async () => {
      vi.advanceTimersByTime(900);
      await Promise.resolve();
    });

    vi.useRealTimers();

    expect(putMock).toHaveBeenCalled();
    const [[, opts]] = putMock.mock.calls as [[string, RequestInit]];
    const body = JSON.parse(opts.body as string) as { bookmarks: Bookmark[] };
    expect(body.bookmarks).toContainEqual({ id: 2, keyword: "Jazz" });
  });

  it("sends a PUT when the user clears all bookmarks after a GET failure", async () => {
    vi.useFakeTimers();

    const localData: Bookmark[] = [{ id: 9, keyword: "Funk" }];
    localStorage.setItem(SERVER_KEY, JSON.stringify(localData));

    const putMock = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response),
    );

    // First call fails (500), any subsequent call is the PUT.
    let callCount = 0;
    globalThis.fetch = vi.fn((url: string, opts?: RequestInit) => {
      callCount++;
      if (callCount === 1) {
        return Promise.resolve({ ok: false, status: 500 } as Response);
      }
      return putMock(url, opts);
    }) as unknown as typeof fetch;

    const { result } = renderHook(() =>
      usePersistedBookmarks<Bookmark>(SERVER_PREFIX, SERVER_ENDPOINT),
    );

    // Let the GET fail and the catch handler run.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Clear all bookmarks — results in [] which previously matched the wrong baseline.
    await act(async () => {
      result.current[1]([]);
    });

    // Advance past the debounce.
    await act(async () => {
      vi.advanceTimersByTime(900);
      await Promise.resolve();
    });

    vi.useRealTimers();

    expect(putMock).toHaveBeenCalled();
    const [[, opts]] = putMock.mock.calls as [[string, RequestInit]];
    const body = JSON.parse(opts.body as string) as { bookmarks: Bookmark[] };
    expect(body.bookmarks).toEqual([]);
  });

  it("does not send a PUT when server data replaces localStorage data on mount", async () => {
    const localData: Bookmark[] = [{ id: 1, keyword: "Pop" }];
    const serverData: Bookmark[] = [{ id: 2, keyword: "Jazz" }];
    localStorage.setItem(SERVER_KEY, JSON.stringify(localData));

    const fetchMock = makeFetchOk(serverData);
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    renderHook(() => usePersistedBookmarks<Bookmark>(SERVER_PREFIX, SERVER_ENDPOINT));
    await act(async () => {});

    // Only the initial GET should have fired; no PUT back to the server
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [[url, opts]] = fetchMock.mock.calls as [[string, RequestInit | undefined]];
    expect(url).toBe(SERVER_ENDPOINT);
    expect(opts?.method).toBeUndefined(); // GET (no method)
  });
});

describe("usePersistedBookmarks — pendingSync and offline retry", () => {
  let originalFetch: typeof globalThis.fetch;
  let onlineListeners: Array<() => void>;
  let originalAddEventListener: typeof window.addEventListener;
  let originalRemoveEventListener: typeof window.removeEventListener;

  beforeEach(() => {
    localStorage.clear();
    originalFetch = globalThis.fetch;
    onlineListeners = [];

    originalAddEventListener = window.addEventListener.bind(window);
    originalRemoveEventListener = window.removeEventListener.bind(window);

    vi.spyOn(window, "addEventListener").mockImplementation(
      (type: string, handler: EventListenerOrEventListenerObject, ...args: unknown[]) => {
        if (type === "online") {
          onlineListeners.push(handler as () => void);
        } else {
          (originalAddEventListener as typeof window.addEventListener)(
            type,
            handler,
            ...(args as [boolean?]),
          );
        }
      },
    );

    vi.spyOn(window, "removeEventListener").mockImplementation(
      (type: string, handler: EventListenerOrEventListenerObject, ...args: unknown[]) => {
        if (type === "online") {
          onlineListeners = onlineListeners.filter((l) => l !== handler);
        } else {
          (originalRemoveEventListener as typeof window.removeEventListener)(
            type,
            handler,
            ...(args as [boolean?]),
          );
        }
      },
    );

    vi.mocked(useUser).mockReturnValue({
      user: { id: USER_ID },
      isLoaded: true,
      isSignedIn: true,
    } as ReturnType<typeof useUser>);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    vi.mocked(useUser).mockReset();
    vi.mocked(useUser).mockReturnValue({
      user: { id: USER_ID },
      isLoaded: true,
      isSignedIn: true,
    } as ReturnType<typeof useUser>);
  });

  it("sets pendingSync to true when a PUT fails and clears it on success", async () => {
    vi.useFakeTimers();

    const serverData: Bookmark[] = [{ id: 1, keyword: "Pop" }];
    let callCount = 0;
    const retryMock = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response),
    );

    globalThis.fetch = vi.fn(() => {
      callCount++;
      if (callCount === 1) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ bookmarks: serverData }),
        } as Response);
      }
      return Promise.reject(new Error("offline"));
    }) as unknown as typeof fetch;

    const { result } = renderHook(() =>
      usePersistedBookmarks<Bookmark>(SERVER_PREFIX, SERVER_ENDPOINT),
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // pendingSync should start false
    expect(result.current[2]).toBe(false);

    // Add a bookmark
    await act(async () => {
      result.current[1]((prev) => [...prev, { id: 2, keyword: "Jazz" }]);
    });

    // Advance past debounce — PUT will fail
    await act(async () => {
      vi.advanceTimersByTime(900);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current[2]).toBe(true);

    // Now simulate coming back online with a successful PUT
    globalThis.fetch = retryMock as unknown as typeof fetch;

    await act(async () => {
      onlineListeners.forEach((l) => l());
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(retryMock).toHaveBeenCalled();
    expect(result.current[2]).toBe(false);

    vi.useRealTimers();
  });

  it("retries the pending snapshot automatically when the online event fires", async () => {
    vi.useFakeTimers();

    const serverData: Bookmark[] = [{ id: 1, keyword: "Pop" }];
    let callCount = 0;
    const retryMock = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response),
    );

    globalThis.fetch = vi.fn(() => {
      callCount++;
      if (callCount === 1) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ bookmarks: serverData }),
        } as Response);
      }
      return Promise.reject(new Error("offline"));
    }) as unknown as typeof fetch;

    const { result } = renderHook(() =>
      usePersistedBookmarks<Bookmark>(SERVER_PREFIX, SERVER_ENDPOINT),
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    await act(async () => {
      result.current[1]((prev) => [...prev, { id: 2, keyword: "Jazz" }]);
    });

    await act(async () => {
      vi.advanceTimersByTime(900);
      await Promise.resolve();
      await Promise.resolve();
    });

    // PUT failed; simulate reconnect
    globalThis.fetch = retryMock as unknown as typeof fetch;

    await act(async () => {
      onlineListeners.forEach((l) => l());
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(retryMock).toHaveBeenCalledTimes(1);
    const [[, opts]] = retryMock.mock.calls as [[string, RequestInit]];
    const body = JSON.parse(opts.body as string) as { bookmarks: Bookmark[] };
    expect(body.bookmarks).toContainEqual({ id: 2, keyword: "Jazz" });

    vi.useRealTimers();
  });

  it("does not retry when there is no pending snapshot", async () => {
    const serverData: Bookmark[] = [{ id: 1, keyword: "Pop" }];
    const putMock = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as Response),
    );

    let callCount = 0;
    globalThis.fetch = vi.fn(() => {
      callCount++;
      if (callCount === 1) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ bookmarks: serverData }),
        } as Response);
      }
      return putMock();
    }) as unknown as typeof fetch;

    renderHook(() => usePersistedBookmarks<Bookmark>(SERVER_PREFIX, SERVER_ENDPOINT));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Simulate coming online without any failed PUT
    await act(async () => {
      onlineListeners.forEach((l) => l());
      await Promise.resolve();
    });

    expect(putMock).not.toHaveBeenCalled();
  });
});
