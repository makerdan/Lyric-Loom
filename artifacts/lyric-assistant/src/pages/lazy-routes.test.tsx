import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import React, { lazy, Suspense } from "react";
import { Router } from "wouter";

/* ------------------------------------------------------------------ */
/* Module mocks (hoisted by vitest)                                     */
/* ------------------------------------------------------------------ */

vi.mock("@workspace/api-client-react", () => ({
  // ChatPage
  useSendChatMessage: () => ({ isPending: false, mutate: vi.fn() }),
  useSaveSong: () => ({ isPending: false, mutate: vi.fn() }),
  useUpdateSong: () => ({ isPending: false, mutate: vi.fn() }),
  useUpdateSettings: () => ({ isPending: false, mutate: vi.fn() }),
  getListSongsQueryKey: () => ["songs"],
  setAuthTokenGetter: vi.fn(),

  // WorkspacePage
  useListSongs: () => ({ data: [], isLoading: false }),
  useListFolders: () => ({ data: [], isLoading: false }),
  useListStarredSongs: () => ({ data: [] }),
  useListRecentSongs: () => ({ data: [] }),
  useCreateFolder: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateFolder: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteFolder: () => ({ mutate: vi.fn(), isPending: false }),
  useMoveSong: () => ({ mutate: vi.fn(), isPending: false }),
  useRestoreFromTrash: () => ({ mutate: vi.fn(), isPending: false }),
  useEmptyTrash: () => ({ mutate: vi.fn(), isPending: false }),
  getListFoldersQueryKey: () => ["folders"],
  getListStarredSongsQueryKey: () => ["starred"],
  getListRecentSongsQueryKey: () => ["recent"],
  getExportFolderUrl: () => "/export",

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
}));

vi.mock("@clerk/react", () => ({
  useUser: () => ({ user: null, isLoaded: true }),
  useClerk: () => ({
    signOut: vi.fn(),
    openUserProfile: vi.fn(),
    addListener: vi.fn(() => vi.fn()),
  }),
  useAuth: () => ({ getToken: vi.fn(() => null), isSignedIn: false }),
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
/* Shared helper                                                         */
/* ------------------------------------------------------------------ */

const FALLBACK_TESTID = "page-loading-fallback";

function withSuspense(Component: React.ComponentType) {
  return (
    <Router>
      <Suspense fallback={<div data-testid={FALLBACK_TESTID} />}>
        <Component />
      </Suspense>
    </Router>
  );
}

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
/* Mount tests — one per lazy route                                      */
/* ------------------------------------------------------------------ */

describe("Lazy page routes mount under Suspense boundary", () => {
  it("LyricLensPage mounts without crashing", async () => {
    const LazyPage = lazy(() =>
      import("@/pages/lyric-lens").then((m) => ({ default: m.LyricLensPage })),
    );
    render(withSuspense(LazyPage));
    await waitFor(() => expect(screen.getByText("Lyric Lens")).toBeInTheDocument());
  });

  it("CoverArtPage mounts without crashing", async () => {
    const LazyPage = lazy(() =>
      import("@/pages/cover-art").then((m) => ({ default: m.CoverArtPage })),
    );
    render(withSuspense(LazyPage));
    await waitFor(() => expect(screen.getByText("Cover Art")).toBeInTheDocument());
  });

  it("NotFound mounts without crashing", async () => {
    const LazyPage = lazy(() => import("@/pages/not-found"));
    render(withSuspense(LazyPage));
    await waitFor(() => expect(screen.getByText(/404/i)).toBeInTheDocument());
  });

  it("LandingPage mounts without crashing", async () => {
    const LazyPage = lazy(() =>
      import("@/pages/landing").then((m) => ({ default: m.LandingPage })),
    );
    render(withSuspense(LazyPage));
    await waitFor(() => expect(screen.getByText(/AI-Powered Music Creation/i)).toBeInTheDocument());
  });

  it("ChatPage mounts without crashing", async () => {
    const LazyPage = lazy(() => import("@/pages/chat").then((m) => ({ default: m.ChatPage })));
    render(withSuspense(LazyPage));
    await waitFor(
      () =>
        expect(
          screen.getByRole("heading", { name: /what are we writing today/i }),
        ).toBeInTheDocument(),
      { timeout: 5000 },
    );
  });

  it("TermsPage mounts without crashing", async () => {
    const LazyPage = lazy(() => import("@/pages/terms").then((m) => ({ default: m.TermsPage })));
    render(withSuspense(LazyPage));
    await waitFor(() => expect(screen.getByText("Music Terms Database")).toBeInTheDocument());
  });

  it("SettingsPage mounts without crashing", async () => {
    const LazyPage = lazy(() =>
      import("@/pages/settings").then((m) => ({ default: m.SettingsPage })),
    );
    render(withSuspense(LazyPage));
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument(),
    );
  });

  it("KnowledgePage mounts without crashing", async () => {
    const LazyPage = lazy(() =>
      import("@/pages/knowledge").then((m) => ({ default: m.KnowledgePage })),
    );
    render(withSuspense(LazyPage));
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Knowledge Base" })).toBeInTheDocument(),
    );
  });

  it("WorkspacePage mounts without crashing", async () => {
    const LazyPage = lazy(() =>
      import("@/pages/workspace").then((m) => ({ default: m.WorkspacePage })),
    );
    render(withSuspense(LazyPage));
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "My Songs" })).toBeInTheDocument(),
    );
  });
});
