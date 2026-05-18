import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import React, { lazy, Suspense } from "react";
import { Router } from "wouter";

/* ------------------------------------------------------------------ */
/* Hoisted mutable state (used across mock factories)                   */
/* ------------------------------------------------------------------ */

const authState = vi.hoisted(() => ({
  isSignedIn: false,
  user: null as null | { id: string; fullName: string },
}));

/* ------------------------------------------------------------------ */
/* Module mocks (hoisted by vitest)                                     */
/* ------------------------------------------------------------------ */

vi.mock("@workspace/api-client-react", () => ({
  // ChatPage
  useSendChatMessage: () => ({ isPending: false, mutate: vi.fn() }),
  useSaveSong: () => ({ isPending: false, mutate: vi.fn() }),
  useUpdateSong: () => ({ isPending: false, mutate: vi.fn() }),
  useUpdateSettings: () => ({ isPending: false, mutate: vi.fn() }),
  useEnsureMainBranch: () => ({ isPending: false, mutate: vi.fn() }),
  useCreateSnapshot: () => ({ isPending: false, mutate: vi.fn() }),
  useListBranches: () => ({ data: [], isLoading: false }),
  createSnapshot: vi.fn().mockResolvedValue({}),
  listSnapshots: vi.fn().mockResolvedValue([]),
  getListSongsQueryKey: () => ["songs"],
  getListBranchesQueryKey: () => ["branches"],
  setAuthTokenGetter: vi.fn(),

  // WorkspacePage
  useListSongs: () => ({ data: { items: [], nextCursor: null, total: 0 }, isLoading: false }),
  useGetSong: () => ({ data: undefined, isLoading: false }),
  getGetSongQueryKey: (id: number) => ["/api/songs", id],
  getSong: vi.fn().mockResolvedValue(undefined),
  useListFolders: () => ({ data: [], isLoading: false }),
  useListStarredSongs: () => ({ data: [] }),
  useListRecentSongs: () => ({ data: [] }),
  useCreateFolder: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateFolder: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteFolder: () => ({ mutate: vi.fn(), isPending: false }),
  useMoveSong: () => ({ mutate: vi.fn(), isPending: false }),
  useRestoreFromTrash: () => ({ mutate: vi.fn(), isPending: false }),
  useEmptyTrash: () => ({ mutate: vi.fn(), isPending: false }),
  useGetSearchStatus: () => ({ data: { semanticSearchAvailable: true }, isLoading: false }),
  getGetSearchStatusQueryKey: () => ["search-status"],
  getListFoldersQueryKey: () => ["folders"],
  getListStarredSongsQueryKey: () => ["starred"],
  getListRecentSongsQueryKey: () => ["recent"],
  getExportFolderUrl: () => "/export",
  useImportSongs: () => ({ mutate: vi.fn(), isPending: false }),
  useExportSongsZip: () => ({ mutate: vi.fn(), isPending: false }),

  // TermsPage
  useGetTerms: () => ({ data: { terms: [] }, isLoading: false, isError: false }),
  usePatchTermVerified: () => ({ mutate: vi.fn() }),
  useVerifyTerm: () => ({ mutate: vi.fn() }),
  useUnverifyTerm: () => ({ mutate: vi.fn() }),
  getGetTermsQueryKey: () => ["terms"],

  // TermsPage + SettingsPage
  useGetSettings: () => ({ data: undefined, isLoading: false }),
  getGetSettingsQueryKey: () => ["settings"],

  // KnowledgePage
  useGetKnowledgeDocs: () => ({ data: [], isLoading: false, isError: false }),
  useImportKnowledgeDoc: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteKnowledgeDoc: () => ({ mutate: vi.fn() }),
  useToggleKnowledgeDoc: () => ({ mutate: vi.fn() }),
  getGetKnowledgeDocsQueryKey: () => ["knowledge-docs"],
}));

vi.mock("@/components/workspace/FolderTree", () => ({
  FolderTree: () => React.createElement("div", null, "FolderTree"),
}));
vi.mock("@/components/workspace/SongCardFull", () => ({
  SongCardFull: () => null,
}));
vi.mock("@/components/workspace/FolderDialog", () => ({
  FolderDialog: () => null,
}));
vi.mock("@/components/workspace/SmartFolderDialog", () => ({
  SmartFolderDialog: () => null,
}));
vi.mock("@/components/workspace/MoveSongDialog", () => ({
  MoveSongDialog: () => null,
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/contexts/UserPreferencesContext", () => ({
  useUserPreferences: () => ({
    autoSave: false,
    showWordCount: false,
    lineNumbers: false,
    spellcheck: true,
    reduceMotion: false,
    fontSize: "medium",
    theme: "system",
    colorAccent: "blue",
    compactMode: false,
  }),
}));

vi.mock("@/hooks/use-debounce", () => ({
  useDebounce: (v: unknown) => v,
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({
    invalidateQueries: vi.fn(),
    setQueryData: vi.fn(),
    clear: vi.fn(),
  }),
  useQuery: () => ({
    data: undefined,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useMutation: () => ({
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
    isError: false,
    isSuccess: false,
    reset: vi.fn(),
  }),
  useInfiniteQuery: () => ({
    data: undefined,
    isLoading: false,
    hasNextPage: false,
    fetchNextPage: vi.fn(),
  }),
}));

vi.mock("@clerk/react", () => ({
  useUser: () => ({ user: authState.user, isLoaded: true }),
  useClerk: () => ({
    signOut: vi.fn(),
    openUserProfile: vi.fn(),
    addListener: vi.fn(() => vi.fn()),
  }),
  useAuth: () => ({ getToken: vi.fn(() => null), isSignedIn: authState.isSignedIn }),
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    asChild: _a,
    ...props
  }: React.HTMLAttributes<HTMLButtonElement> & { asChild?: boolean }) =>
    React.createElement("button", props as React.ButtonHTMLAttributes<HTMLButtonElement>, children),
}));

/* ------------------------------------------------------------------ */
/* Shared helpers                                                        */
/* ------------------------------------------------------------------ */

const FALLBACK_TESTID = "page-loading-fallback";
const ERROR_BOUNDARY_TESTID = "error-boundary-fallback";

function withSuspense(Component: React.ComponentType) {
  return (
    <Router>
      <Suspense fallback={<div data-testid={FALLBACK_TESTID} />}>
        <Component />
      </Suspense>
    </Router>
  );
}

class TestErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return React.createElement("div", { "data-testid": ERROR_BOUNDARY_TESTID }, "Error caught");
    }
    return this.props.children;
  }
}

/* ------------------------------------------------------------------ */
/* Storage isolation                                                     */
/* ------------------------------------------------------------------ */

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  authState.isSignedIn = false;
  authState.user = null;
});

/* ------------------------------------------------------------------ */
/* Named-export identity checks                                          */
/* ------------------------------------------------------------------ */

describe("Page module default exports match named exports", () => {
  it("chat default export is ChatPage", async () => {
    const m = await import("@/pages/chat");
    expect(m.default).toBe(m.ChatPage);
  });

  it("knowledge default export is KnowledgePage", async () => {
    const m = await import("@/pages/knowledge");
    expect(m.default).toBe(m.KnowledgePage);
  });

  it("terms default export is TermsPage", async () => {
    const m = await import("@/pages/terms");
    expect(m.default).toBe(m.TermsPage);
  });

  it("settings default export is SettingsPage", async () => {
    const m = await import("@/pages/settings");
    expect(m.default).toBe(m.SettingsPage);
  });

  it("workspace default export is WorkspacePage", async () => {
    const m = await import("@/pages/workspace");
    expect(m.default).toBe(m.WorkspacePage);
  });

  it("lyric-lens default export is LyricLensPage", async () => {
    const m = await import("@/pages/lyric-lens");
    expect(m.default).toBe(m.LyricLensPage);
  });

  it("cover-art default export is CoverArtPage", async () => {
    const m = await import("@/pages/cover-art");
    expect(m.default).toBe(m.CoverArtPage);
  });

  it("landing default export is LandingPage", async () => {
    const m = await import("@/pages/landing");
    expect(m.default).toBe(m.LandingPage);
  });
});

/* ------------------------------------------------------------------ */
/* Suspense fallback pattern test                                        */
/* ------------------------------------------------------------------ */

describe("Suspense fallback pattern", () => {
  it("shows the fallback while a lazy component is pending, then renders the component", async () => {
    let resolve!: (m: { default: React.FC }) => void;
    const pending = new Promise<{ default: React.FC }>((res) => {
      resolve = res;
    });
    const SlowComponent = lazy(() => pending);

    const { getByTestId, queryByTestId, getByText } = render(
      <Suspense fallback={<div data-testid={FALLBACK_TESTID} />}>
        <SlowComponent />
      </Suspense>,
    );

    expect(getByTestId(FALLBACK_TESTID)).toBeInTheDocument();

    await act(async () => {
      resolve({ default: () => React.createElement("div", null, "Resolved!") });
      await pending;
    });

    await waitFor(() => expect(queryByTestId(FALLBACK_TESTID)).not.toBeInTheDocument());
    expect(getByText("Resolved!")).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* Rejected lazy import — error boundary test                           */
/* ------------------------------------------------------------------ */

describe("Rejected lazy import", () => {
  it("is caught by an error boundary instead of producing a blank screen", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const FailingComponent = lazy(() => Promise.reject(new Error("chunk load failed")));

    await act(async () => {
      render(
        <TestErrorBoundary>
          <Suspense fallback={<div data-testid={FALLBACK_TESTID} />}>
            <FailingComponent />
          </Suspense>
        </TestErrorBoundary>,
      );
    });

    await waitFor(() => expect(screen.getByTestId(ERROR_BOUNDARY_TESTID)).toBeInTheDocument());
    expect(screen.queryByTestId(FALLBACK_TESTID)).not.toBeInTheDocument();

    consoleErrorSpy.mockRestore();
  });
});

/* ------------------------------------------------------------------ */
/* Mount tests — unauthenticated (default) — one per lazy route         */
/* ------------------------------------------------------------------ */

describe("Lazy page routes mount under Suspense boundary (unauthenticated)", () => {
  it("LyricLensPage mounts without crashing", async () => {
    const LazyPage = lazy(() => import("@/pages/lyric-lens"));
    await act(async () => {
      render(withSuspense(LazyPage));
    });
    await waitFor(() => expect(screen.queryByTestId(FALLBACK_TESTID)).not.toBeInTheDocument());
    expect(screen.queryByTestId(ERROR_BOUNDARY_TESTID)).not.toBeInTheDocument();
  });

  it("CoverArtPage mounts without crashing", async () => {
    const LazyPage = lazy(() => import("@/pages/cover-art"));
    await act(async () => {
      render(withSuspense(LazyPage));
    });
    await waitFor(() => expect(screen.getByText("Cover Art")).toBeInTheDocument());
  });

  it("NotFound mounts without crashing", async () => {
    const LazyPage = lazy(() => import("@/pages/not-found"));
    await act(async () => {
      render(withSuspense(LazyPage));
    });
    await waitFor(() => expect(screen.getByText(/404/i)).toBeInTheDocument());
  });

  it("LandingPage mounts without crashing", async () => {
    const LazyPage = lazy(() => import("@/pages/landing"));
    await act(async () => {
      render(withSuspense(LazyPage));
    });
    await waitFor(() => expect(screen.getByText(/Write songs that/i)).toBeInTheDocument());
  });

  it("ChatPage mounts without crashing", async () => {
    const LazyPage = lazy(() => import("@/pages/chat"));
    await act(async () => {
      render(withSuspense(LazyPage));
    });
    await waitFor(
      () =>
        expect(
          screen.getByRole("heading", { name: /what are we writing today/i }),
        ).toBeInTheDocument(),
      { timeout: 5000 },
    );
  });

  it("TermsPage mounts without crashing", async () => {
    const LazyPage = lazy(() => import("@/pages/terms"));
    await act(async () => {
      render(withSuspense(LazyPage));
    });
    await waitFor(() => expect(screen.getByText("Music Terms Database")).toBeInTheDocument());
  });

  it("SettingsPage mounts without crashing", async () => {
    const LazyPage = lazy(() => import("@/pages/settings"));
    await act(async () => {
      render(withSuspense(LazyPage));
    });
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument(),
    );
  });

  it("KnowledgePage mounts without crashing", async () => {
    const LazyPage = lazy(() => import("@/pages/knowledge"));
    await act(async () => {
      render(withSuspense(LazyPage));
    });
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Knowledge Base" })).toBeInTheDocument(),
    );
  });

  it("WorkspacePage mounts without crashing", async () => {
    const LazyPage = lazy(() => import("@/pages/workspace"));
    await act(async () => {
      render(withSuspense(LazyPage));
    });
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Song Library" })).toBeInTheDocument(),
    );
  });
});

/* ------------------------------------------------------------------ */
/* Mount tests — authenticated branch                                    */
/* ------------------------------------------------------------------ */

describe("Lazy page routes mount under Suspense boundary (authenticated)", () => {
  beforeEach(() => {
    authState.isSignedIn = true;
    authState.user = { id: "user_test_001", fullName: "Test User" };
  });

  it("ChatPage mounts cleanly when signed in", async () => {
    const LazyPage = lazy(() => import("@/pages/chat"));
    await act(async () => {
      render(withSuspense(LazyPage));
    });
    await waitFor(
      () =>
        expect(
          screen.getByRole("heading", { name: /what are we writing today/i }),
        ).toBeInTheDocument(),
      { timeout: 5000 },
    );
  });

  it("SettingsPage mounts cleanly when signed in", async () => {
    const LazyPage = lazy(() => import("@/pages/settings"));
    await act(async () => {
      render(withSuspense(LazyPage));
    });
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument(),
    );
  });
});
