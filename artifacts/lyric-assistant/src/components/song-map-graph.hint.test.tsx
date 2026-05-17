import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import { SongMapGraph } from "./song-map-graph";
import type { ParsedLyrics } from "@/lib/lyric-parser";

vi.mock("@/lib/deconstructor", () => ({
  buildConnectionsAll: () => [],
}));

vi.mock("@/components/workspace/MergeSongDialog", () => ({
  MergeSongDialog: () => null,
}));

const HINT_KEY = "lyric-loom-song-map-node-hint-dismissed";

const PARSED: ParsedLyrics = {
  sections: [
    {
      id: "section-1",
      label: "Verse 1",
      type: "verse",
      lines: [
        { id: "line-1", text: "Hello world", lineIndex: 0 },
        { id: "line-2", text: "Goodbye world", lineIndex: 1 },
      ],
    },
  ],
  totalLines: 2,
};

const NOOP = () => {};

function renderGraph(songId?: number | null) {
  return render(
    <SongMapGraph
      parsed={PARSED}
      selectedLineId={null}
      highlightedLineId={null}
      onNodeHover={NOOP}
      onNodeLeave={NOOP}
      onNodeClick={NOOP}
      songId={songId}
      songTitle="Test Song"
    />,
  );
}

beforeEach(() => {
  localStorage.removeItem(HINT_KEY);
});

afterEach(() => {
  vi.clearAllMocks();
  localStorage.removeItem(HINT_KEY);
});

describe("Song Map right-click discoverability hint", () => {
  it("shows the hint when songId is provided and it has not been dismissed", () => {
    renderGraph(1);
    expect(screen.getByTestId("song-map-hint")).toBeTruthy();
    expect(screen.getByText(/right-click a node/i)).toBeTruthy();
  });

  it("does not show the hint when songId is null", () => {
    renderGraph(null);
    expect(screen.queryByTestId("song-map-hint")).toBeNull();
  });

  it("does not show the hint when songId is undefined", () => {
    renderGraph(undefined);
    expect(screen.queryByTestId("song-map-hint")).toBeNull();
  });

  it("hides the hint when the dismiss button is clicked", () => {
    renderGraph(1);
    const dismissBtn = screen.getByRole("button", { name: /dismiss hint/i });
    fireEvent.click(dismissBtn);
    expect(screen.queryByTestId("song-map-hint")).toBeNull();
  });

  it("persists dismissal to localStorage when the dismiss button is clicked", () => {
    renderGraph(1);
    const dismissBtn = screen.getByRole("button", { name: /dismiss hint/i });
    fireEvent.click(dismissBtn);
    expect(localStorage.getItem(HINT_KEY)).toBe("1");
  });

  it("does not show the hint when localStorage already has the dismissed flag", () => {
    localStorage.setItem(HINT_KEY, "1");
    renderGraph(1);
    expect(screen.queryByTestId("song-map-hint")).toBeNull();
  });

  it("mentions long-press for touch users", () => {
    renderGraph(1);
    expect(screen.getByText(/long-press on touch/i)).toBeTruthy();
  });

  it("hides the hint when a node is selected with Enter", () => {
    renderGraph(1);
    expect(screen.getByTestId("song-map-hint")).toBeTruthy();
    const node = screen.getAllByRole("button", { name: /verse 1/i })[0];
    fireEvent.keyDown(node, { key: "Enter" });
    expect(screen.queryByTestId("song-map-hint")).toBeNull();
  });

  it("hides the hint when a node is selected with Space", () => {
    renderGraph(1);
    expect(screen.getByTestId("song-map-hint")).toBeTruthy();
    const node = screen.getAllByRole("button", { name: /verse 1/i })[0];
    fireEvent.keyDown(node, { key: " " });
    expect(screen.queryByTestId("song-map-hint")).toBeNull();
  });

  it("persists dismissal to localStorage when a node is selected with Enter", () => {
    renderGraph(1);
    const node = screen.getAllByRole("button", { name: /verse 1/i })[0];
    fireEvent.keyDown(node, { key: "Enter" });
    expect(localStorage.getItem(HINT_KEY)).toBe("1");
  });
});
