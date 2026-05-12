import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { usePersistedBookmarks } from "./use-persisted-bookmarks";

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
