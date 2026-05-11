import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { CoverArtAsset } from "@/lib/cover-art-api";

/* ------------------------------------------------------------------ */
/* Module mocks (hoisted before imports)                                */
/* ------------------------------------------------------------------ */

const mockListAssets = vi.fn();
const mockAttachBranchCover = vi.fn();
const mockDetachBranchCover = vi.fn();
const mockGetBranchCover = vi.fn();

vi.mock("@/lib/cover-art-api", () => ({
  listAssets: (...args: unknown[]) => mockListAssets(...args),
  attachBranchCover: (...args: unknown[]) => mockAttachBranchCover(...args),
  detachBranchCover: (...args: unknown[]) => mockDetachBranchCover(...args),
  getBranchCover: (...args: unknown[]) => mockGetBranchCover(...args),
}));

const mockToast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mockToast }),
}));

/* For BranchesModal tests — mock api client + wouter */
vi.mock("@workspace/api-client-react", () => ({
  useListBranches: (_songId: number, _opts: unknown) => ({
    data: [
      { id: 11, name: "Main", isMain: true, snapshotCount: 3 },
      { id: 22, name: "Verse 2 alt", isMain: false, snapshotCount: 1 },
    ],
    isLoading: false,
  }),
  useDeleteBranch: () => ({ mutate: vi.fn(), isPending: false }),
  getListBranchesQueryKey: (songId: number) => ["branches", songId],
}));

vi.mock("wouter", () => ({
  Link: ({ children, ...props }: { children: ReactNode } & Record<string, unknown>) => (
    <a {...(props as Record<string, unknown>)}>{children}</a>
  ),
}));

/* Import components after mocks */
import { BranchCoverPicker } from "./BranchCoverPicker";
import { BranchesModal } from "./BranchesModal";

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

const ASSET_A: CoverArtAsset = {
  id: 101,
  storageKey: "key-a",
  url: "/img/a.png",
  thumbUrl: "/img/a-thumb.png",
  mimeType: "image/png",
  width: 512,
  height: 512,
  sourceType: "generated",
  parentAssetId: null,
  modelId: "m1",
  prompt: "A neon skyline",
  createdAt: "2025-01-01T00:00:00Z",
};

const ASSET_B: CoverArtAsset = {
  ...ASSET_A,
  id: 202,
  thumbUrl: "/img/b-thumb.png",
  url: "/img/b.png",
  storageKey: "key-b",
  prompt: "Forest at dawn",
};

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function renderWithClient(ui: ReactNode, client = makeClient()) {
  const utils = render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  return { ...utils, client };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockListAssets.mockResolvedValue({ items: [ASSET_A, ASSET_B], nextCursor: null });
  mockAttachBranchCover.mockResolvedValue(undefined);
  mockDetachBranchCover.mockResolvedValue(undefined);
  mockGetBranchCover.mockResolvedValue(null);
});

/* ------------------------------------------------------------------ */
/* BranchCoverPicker                                                    */
/* ------------------------------------------------------------------ */

describe("BranchCoverPicker — library rendering", () => {
  it("renders assets fetched from listAssets", async () => {
    renderWithClient(
      <BranchCoverPicker
        open
        branchId={42}
        branchName="Verse 2 alt"
        existingCover={null}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(mockListAssets).toHaveBeenCalledTimes(1);
    });

    const thumbs = await screen.findAllByRole("img");
    const srcList = thumbs.map((img) => (img as HTMLImageElement).getAttribute("src"));
    expect(srcList).toContain(ASSET_A.thumbUrl);
    expect(srcList).toContain(ASSET_B.thumbUrl);
  });

  it("shows the empty-library message when there are no assets", async () => {
    mockListAssets.mockResolvedValue({ items: [], nextCursor: null });

    renderWithClient(
      <BranchCoverPicker
        open
        branchId={42}
        branchName="Verse 2 alt"
        existingCover={null}
        onClose={vi.fn()}
      />,
    );

    expect(await screen.findByText(/your library is empty/i)).toBeInTheDocument();
  });
});

describe("BranchCoverPicker — attach flow", () => {
  it("calls attachBranchCover with the chosen asset id and closes the picker", async () => {
    const onClose = vi.fn();
    renderWithClient(
      <BranchCoverPicker
        open
        branchId={42}
        branchName="Verse 2 alt"
        existingCover={null}
        onClose={onClose}
      />,
    );

    const thumb = await screen.findByAltText(ASSET_A.prompt!);
    fireEvent.click(thumb.closest("button")!);

    await waitFor(() => {
      expect(mockAttachBranchCover).toHaveBeenCalledTimes(1);
      expect(mockAttachBranchCover).toHaveBeenCalledWith(42, ASSET_A.id);
    });

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('invalidates the ["branch-cover", branchId] query key after a successful attach', async () => {
    const client = makeClient();
    const invalidateSpy = vi.spyOn(client, "invalidateQueries");

    renderWithClient(
      <BranchCoverPicker
        open
        branchId={42}
        branchName="Verse 2 alt"
        existingCover={null}
        onClose={vi.fn()}
      />,
      client,
    );

    const thumb = await screen.findByAltText(ASSET_A.prompt!);
    fireEvent.click(thumb.closest("button")!);

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledTimes(1);
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["branch-cover", 42] });
    });
  });
});

describe("BranchCoverPicker — remove flow", () => {
  it("renders the Remove cover button only when there is an existing cover", async () => {
    const { rerender, client } = renderWithClient(
      <BranchCoverPicker
        open
        branchId={42}
        branchName="Verse 2 alt"
        existingCover={null}
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: /remove cover/i })).not.toBeInTheDocument();

    rerender(
      <QueryClientProvider client={client}>
        <BranchCoverPicker
          open
          branchId={42}
          branchName="Verse 2 alt"
          existingCover={ASSET_A}
          onClose={vi.fn()}
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("button", { name: /remove cover/i })).toBeInTheDocument();
  });

  it("calls detachBranchCover and closes the picker when Remove cover is clicked", async () => {
    const onClose = vi.fn();
    renderWithClient(
      <BranchCoverPicker
        open
        branchId={42}
        branchName="Verse 2 alt"
        existingCover={ASSET_A}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /remove cover/i }));

    await waitFor(() => {
      expect(mockDetachBranchCover).toHaveBeenCalledTimes(1);
      expect(mockDetachBranchCover).toHaveBeenCalledWith(42);
    });

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('invalidates the ["branch-cover", branchId] query key after a successful remove', async () => {
    const client = makeClient();
    const invalidateSpy = vi.spyOn(client, "invalidateQueries");

    renderWithClient(
      <BranchCoverPicker
        open
        branchId={42}
        branchName="Verse 2 alt"
        existingCover={ASSET_A}
        onClose={vi.fn()}
      />,
      client,
    );

    fireEvent.click(screen.getByRole("button", { name: /remove cover/i }));

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledTimes(1);
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["branch-cover", 42] });
    });
  });
});

/* ------------------------------------------------------------------ */
/* BranchCoverRow (rendered via BranchesModal)                          */
/* ------------------------------------------------------------------ */

describe("BranchCoverRow — thumbnail rendering", () => {
  it("renders a thumbnail when getBranchCover returns an asset", async () => {
    mockGetBranchCover.mockImplementation(async (branchId: number) =>
      branchId === 22 ? ASSET_A : null,
    );

    renderWithClient(<BranchesModal open songId={1} songTitle="My Song" onClose={vi.fn()} />);

    await waitFor(() => {
      expect(mockGetBranchCover).toHaveBeenCalledTimes(2);
      expect(mockGetBranchCover).toHaveBeenCalledWith(22);
    });

    const thumb = await screen.findByAltText(/branch cover/i);
    expect(thumb).toHaveAttribute("src", ASSET_A.thumbUrl);
  });

  it("renders the dashed placeholder when getBranchCover returns null", async () => {
    mockGetBranchCover.mockResolvedValue(null);

    renderWithClient(<BranchesModal open songId={1} songTitle="My Song" onClose={vi.fn()} />);

    await waitFor(() => {
      expect(mockGetBranchCover).toHaveBeenCalled();
    });

    // No <img alt="Branch cover"> should render when no cover exists.
    expect(screen.queryByAltText(/branch cover/i)).not.toBeInTheDocument();

    // The dashed placeholder buttons (one per branch) carry the "Set cover…" title.
    const setCoverButtons = await screen.findAllByTitle(/set cover/i);
    expect(setCoverButtons.length).toBeGreaterThanOrEqual(1);
  });

  it('uses the "Change cover…" tooltip when a cover is already attached', async () => {
    mockGetBranchCover.mockImplementation(async (branchId: number) =>
      branchId === 22 ? ASSET_A : null,
    );

    renderWithClient(<BranchesModal open songId={1} songTitle="My Song" onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByTitle(/change cover/i)).toBeInTheDocument();
    });
  });
});

afterEach(() => {
  cleanup();
});
