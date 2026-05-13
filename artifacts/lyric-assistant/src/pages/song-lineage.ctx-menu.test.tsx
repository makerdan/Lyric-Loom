import { describe, expect, it, vi, afterEach } from "vitest";
import { render, fireEvent, act, waitFor, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import SongLineagePage from "./song-lineage";

const NOW = new Date().toISOString();

vi.mock("@workspace/api-client-react", async () => {
  const actual = await vi.importActual<object>("@workspace/api-client-react");
  return {
    ...actual,
    getSong: vi.fn(async () => ({
      id: 1,
      songTitle: "Test Song",
      folderId: null,
    })),
    getSongLineage: vi.fn(async () => ({
      songId: 1,
      currentSnapshotId: 101,
      records: [],
      nodes: [
        {
          id: 1,
          kind: "branch",
          label: "main",
          isMain: true,
          parentSnapshotId: null,
          createdAt: NOW,
        },
        {
          id: 101,
          kind: "snapshot" as const,
          label: "snap 1",
          createdAt: NOW,
          branchId: 1,
          parentSnapshotId: null,
          sequenceNumber: 1,
        },
        {
          id: 102,
          kind: "snapshot" as const,
          label: "snap 2",
          createdAt: NOW,
          branchId: 1,
          parentSnapshotId: 101,
          sequenceNumber: 2,
        },
      ],
    })),
    getSnapshot: vi.fn(),
    useGetSong: () => ({ data: { id: 1, songTitle: "Test Song" } }),
    useUpdateSong: () => ({ mutate: vi.fn() }),
    useListSongs: () => ({ data: { items: [] } }),
    useMergeSong: () => ({ mutate: vi.fn(), isPending: false }),
    getGetSongQueryKey: () => ["song", 1],
    getListSongsQueryKey: () => ["songs"],
    getListStarredSongsQueryKey: () => ["starred"],
    getListRecentSongsQueryKey: () => ["recent"],
    getListSnapshotsQueryKey: () => ["snapshots"],
  };
});

vi.mock("wouter", async () => {
  const actual = await vi.importActual<object>("wouter");
  return {
    ...actual,
    useParams: () => ({ songId: "1" }),
    useLocation: () => ["/song/1/lineage", vi.fn()],
  };
});

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

function makeWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={qc}>
        <Router>{children}</Router>
      </QueryClientProvider>
    );
  };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("Song Lineage canvas node context menu", () => {
  it("shows a context menu with 'Merge into another song…' when a node is right-clicked", async () => {
    const Wrapper = makeWrapper();
    render(
      <Wrapper>
        <SongLineagePage />
      </Wrapper>,
    );

    const node = await screen.findByRole("button", { name: /Snapshot snap 1/i });

    act(() => {
      fireEvent.contextMenu(node);
    });

    expect(await screen.findByRole("menuitem", { name: /merge into another song/i })).toBeTruthy();
  });

  it("opens MergeSongDialog when 'Merge into another song…' is clicked in the context menu", async () => {
    const Wrapper = makeWrapper();
    render(
      <Wrapper>
        <SongLineagePage />
      </Wrapper>,
    );

    const node = await screen.findByRole("button", { name: /Snapshot snap 1/i });

    act(() => {
      fireEvent.contextMenu(node);
    });

    const menuItem = await screen.findByRole("menuitem", { name: /merge into another song/i });

    act(() => {
      fireEvent.click(menuItem);
    });

    expect(
      await screen.findByRole("heading", { name: /merge into another song/i }),
    ).toBeTruthy();
  });

  it("closes the context menu when Escape is pressed", async () => {
    const Wrapper = makeWrapper();
    render(
      <Wrapper>
        <SongLineagePage />
      </Wrapper>,
    );

    const node = await screen.findByRole("button", { name: /Snapshot snap 1/i });

    act(() => {
      fireEvent.contextMenu(node);
    });

    await screen.findByRole("menuitem", { name: /merge into another song/i });

    act(() => {
      fireEvent.keyDown(document, { key: "Escape" });
    });

    await waitFor(() => {
      expect(screen.queryByRole("menuitem", { name: /merge into another song/i })).toBeNull();
    });
  });

  it("closes the context menu when clicking outside it", async () => {
    const Wrapper = makeWrapper();
    const { container } = render(
      <Wrapper>
        <SongLineagePage />
      </Wrapper>,
    );

    const node = await screen.findByRole("button", { name: /Snapshot snap 1/i });

    act(() => {
      fireEvent.contextMenu(node);
    });

    await screen.findByRole("menuitem", { name: /merge into another song/i });

    act(() => {
      fireEvent.mouseDown(container);
    });

    await waitFor(() => {
      expect(screen.queryByRole("menuitem", { name: /merge into another song/i })).toBeNull();
    });
  });
});
