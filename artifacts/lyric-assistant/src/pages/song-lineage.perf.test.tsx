import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, act, waitFor } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Router } from "wouter";
import SongLineagePage from "./song-lineage";

// Mock the API client so we can render the page in isolation with a known
// (deliberately small but well-formed) lineage.
vi.mock("@workspace/api-client-react", async () => {
  const actual = await vi.importActual<object>("@workspace/api-client-react");
  return {
    ...actual,
    getSong: vi.fn(async () => ({ id: 1, title: "Test", folderId: null })),
    getSongLineage: vi.fn(async () => {
      const now = new Date().toISOString();
      return {
        songId: 1,
        currentSnapshotId: 1,
        records: [],
        nodes: [
          {
            id: 1,
            kind: "branch",
            label: "main",
            isMain: true,
            parentSnapshotId: null,
            createdAt: now,
          },
          ...Array.from({ length: 6 }, (_, i) => ({
            id: i + 100,
            kind: "snapshot" as const,
            label: `snap ${i + 1}`,
            createdAt: new Date(Date.now() + i * 1000).toISOString(),
            branchId: 1,
            parentSnapshotId: i === 0 ? null : i + 99,
          })),
        ],
      };
    }),
    restoreSnapshot: vi.fn(),
    useGetSong: () => ({ data: { id: 1, title: "Test" } }),
    useUpdateSong: () => ({ mutate: vi.fn() }),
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

let renderCount = 0;
function RenderCounter() {
  const ref = useRef(0);
  useEffect(() => {
    ref.current += 1;
    renderCount = ref.current;
  });
  return null;
}

function makeWrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={qc}>
        <Router>
          <RenderCounter />
          {children}
        </Router>
      </QueryClientProvider>
    );
  };
}

beforeEach(() => {
  renderCount = 0;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("SongLineagePage pan performance", () => {
  it("does not trigger React re-renders on each pointer-move during pan; only on pointer-up", async () => {
    const Wrapper = makeWrapper();
    const { container, findByText } = render(
      <Wrapper>
        <SongLineagePage />
      </Wrapper>,
    );

    // Wait for the lineage canvas to mount (the inner transformed div has
    // will-change: transform applied).
    await waitFor(() => {
      const el = container.querySelector<HTMLDivElement>(
        'div[style*="will-change"]',
      );
      expect(el).toBeTruthy();
    });

    const panEl = container.querySelector<HTMLDivElement>(
      'div[style*="touch-action"]',
    );
    const contentEl = container.querySelector<HTMLDivElement>(
      'div[style*="will-change"]',
    );
    expect(panEl).toBeTruthy();
    expect(contentEl).toBeTruthy();

    const beforeRenders = renderCount;
    const transformBefore = contentEl!.style.transform;

    // Capture the DOM transform after each pointer-move to prove the imperative
    // write path is being used.
    const transformsDuringDrag: string[] = [];

    act(() => {
      fireEvent.pointerDown(panEl!, { button: 0, clientX: 100, clientY: 100 });
      for (let i = 1; i <= 20; i++) {
        fireEvent.pointerMove(panEl!, {
          clientX: 100 + i * 8,
          clientY: 100 + i * 5,
        });
        transformsDuringDrag.push(contentEl!.style.transform);
      }
    });

    // No subtree re-renders during the drag — pan must update the DOM
    // imperatively, not via React state. (RenderCounter is at the Router level
    // so any Page->Canvas state churn that bubbles up would tick this.)
    expect(renderCount).toBe(beforeRenders);

    // DOM transform must have updated and changed between successive moves.
    expect(contentEl!.style.transform).not.toBe(transformBefore);
    expect(contentEl!.style.transform).toMatch(/translate\(/);
    const uniqueTransforms = new Set(transformsDuringDrag);
    expect(uniqueTransforms.size).toBeGreaterThan(5);

    act(() => {
      fireEvent.pointerUp(panEl!);
    });

    // After the gesture ends, the transform stays at the final dragged
    // position (Fit/Reset math reads it from committed React state).
    expect(contentEl!.style.transform).toBe(
      transformsDuringDrag[transformsDuringDrag.length - 1],
    );
  });
});
