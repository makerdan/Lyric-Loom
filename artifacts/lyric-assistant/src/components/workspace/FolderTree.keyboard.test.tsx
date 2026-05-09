import { describe, test, expect, vi, beforeEach } from "vitest";
import { useRef, useState } from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { FolderSortOrder, type Folder, type SavedSongSummary } from "@workspace/api-client-react";
import { FolderTree } from "./FolderTree";

/**
 * Regression tests for keyboard navigation of song treeitems inside the
 * folder tree. Task #347 added role="treeitem", roving tabindex, and
 * arrow/enter/space handlers for songs nested under a folder; before
 * this file there was no automated coverage, so a future edit could
 * silently break keyboard access. These tests cover the four guarantees
 * called out in task #435:
 *
 *   1. Song items inside an open folder have role="treeitem" and the
 *      correct tabIndex values (one rover, the rest -1).
 *   2. ArrowDown / ArrowUp move focus between folder and song treeitems.
 *   3. ArrowLeft on a song moves focus to the parent folder treeitem.
 *   4. Enter / Space on a song trigger the song-level expand/collapse
 *      action (the button with aria-label="Expand song"/"Collapse song").
 */

function makeFolder(id: number, name: string, parentId: number | null = null): Folder {
  return {
    id,
    parentId,
    name,
    color: "#ffffff",
    icon: "folder",
    sortOrder: FolderSortOrder.newest,
    isSmart: false,
    smartFilter: null,
    createdAt: "2025-01-01T00:00:00.000Z",
  };
}

function makeSong(id: number, folderId: number | null, title = `Song ${id}`): SavedSongSummary {
  return {
    id,
    songTitle: title,
    snippet: "",
    keywordStyles: "",
    styleDescription: "",
    notes: "",
    excludeStyles: "",
    createdAt: "2025-01-01T00:00:00.000Z",
    folderId,
    isStarred: false,
    lastOpenedAt: null,
    isDeleted: false,
    deletedAt: null,
    originalFolderId: null,
    branchCount: 0,
    explainerGeneratedAt: null,
    sunoUrl: null,
  };
}

/**
 * Minimal song row that exposes both the "Expand song" toggle (so we can
 * exercise the Enter/Space branch in handleSongKeyDown) and a fallback
 * generic button. We render the song's title for easy querying.
 */
function TestSongRow({ song }: { song: SavedSongSummary }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div data-testid={`song-row-${song.id}`}>
      <button
        type="button"
        aria-label={expanded ? "Collapse song" : "Expand song"}
        onClick={() => setExpanded((v) => !v)}
      >
        {expanded ? "-" : "+"}
      </button>
      <span>{song.songTitle}</span>
    </div>
  );
}

/**
 * Test harness that mirrors how WorkspacePage wires FolderTree, but with
 * just enough scaffolding to drive keyboard events. We pre-expand the
 * folder via the `expandAll` ticker so that nested song treeitems are
 * actually mounted before we start firing key events.
 */
function Harness({ folders, songs }: { folders: Folder[]; songs: SavedSongSummary[] }) {
  const announceRef = useRef<((msg: string) => void) | null>(() => {});
  const [expandTick] = useState(1);
  return (
    <FolderTree
      folders={folders}
      songs={songs}
      renderSong={(song) => <TestSongRow song={song} />}
      onFolderEdit={vi.fn()}
      onFolderDelete={vi.fn()}
      onFolderMove={vi.fn()}
      onFolderExport={vi.fn()}
      collapseAll={0}
      expandAll={expandTick}
      announceRef={announceRef}
      cutItemId={null}
      onPaste={undefined}
    />
  );
}

/**
 * Helper: locate the immediate treeitem ancestor of an arbitrary node.
 * We use this because `renderSong`'s output is wrapped in a treeitem
 * div by FolderTree itself, so the song row's title is several layers
 * inside the focusable element.
 */
function treeitemFor(node: Element): HTMLElement {
  const item = node.closest('[role="treeitem"]');
  if (!item) throw new Error("No enclosing treeitem found");
  return item as HTMLElement;
}

describe("FolderTree — song keyboard navigation (regression for task #347)", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  test("song items inside an open folder are treeitems with correct roving tabindex", () => {
    const folder = makeFolder(1, "Folder One");
    const song = makeSong(10, 1);
    render(<Harness folders={[folder]} songs={[song]} />);

    const songItem = treeitemFor(screen.getByText("Song 10"));
    expect(songItem.getAttribute("role")).toBe("treeitem");

    // The roving tab stop defaults to the first folder, so the nested
    // song treeitem must opt out with tabIndex=-1 until focused.
    const folderItem = screen.getByText("Folder One").closest('[role="treeitem"]') as HTMLElement;
    expect(folderItem.tabIndex).toBe(0);
    expect(songItem.tabIndex).toBe(-1);

    // Focusing the song moves the rover to it; the folder then becomes -1.
    act(() => {
      songItem.focus();
    });
    expect(songItem.tabIndex).toBe(0);
    expect(folderItem.tabIndex).toBe(-1);
  });

  test("ArrowDown / ArrowUp move focus between folder and song treeitems", () => {
    const folder = makeFolder(1, "Folder One");
    const songs = [makeSong(10, 1, "Song A"), makeSong(11, 1, "Song B")];
    render(<Harness folders={[folder]} songs={songs} />);

    const folderItem = screen.getByText("Folder One").closest('[role="treeitem"]') as HTMLElement;
    const songA = treeitemFor(screen.getByText("Song A"));
    const songB = treeitemFor(screen.getByText("Song B"));

    act(() => folderItem.focus());
    expect(document.activeElement).toBe(folderItem);

    fireEvent.keyDown(folderItem, { key: "ArrowDown" });
    expect(document.activeElement).toBe(songA);

    fireEvent.keyDown(songA, { key: "ArrowDown" });
    expect(document.activeElement).toBe(songB);

    fireEvent.keyDown(songB, { key: "ArrowUp" });
    expect(document.activeElement).toBe(songA);

    fireEvent.keyDown(songA, { key: "ArrowUp" });
    expect(document.activeElement).toBe(folderItem);
  });

  test("ArrowLeft on a nested song moves focus to its parent folder treeitem", () => {
    const folder = makeFolder(1, "Folder One");
    const song = makeSong(10, 1, "Nested Song");
    render(<Harness folders={[folder]} songs={[song]} />);

    const folderItem = screen.getByText("Folder One").closest('[role="treeitem"]') as HTMLElement;
    const songItem = treeitemFor(screen.getByText("Nested Song"));

    act(() => songItem.focus());
    fireEvent.keyDown(songItem, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(folderItem);
  });

  test("Enter and Space on a song fire the song's expand/collapse toggle", () => {
    const folder = makeFolder(1, "Folder One");
    const song = makeSong(10, 1, "Toggle Song");
    render(<Harness folders={[folder]} songs={[song]} />);

    const songItem = treeitemFor(screen.getByText("Toggle Song"));
    const toggleBtn = () =>
      songItem.querySelector<HTMLButtonElement>(
        '[aria-label="Expand song"], [aria-label="Collapse song"]',
      )!;

    expect(toggleBtn().getAttribute("aria-label")).toBe("Expand song");

    act(() => songItem.focus());
    fireEvent.keyDown(songItem, { key: "Enter" });
    expect(toggleBtn().getAttribute("aria-label")).toBe("Collapse song");

    fireEvent.keyDown(songItem, { key: " " });
    expect(toggleBtn().getAttribute("aria-label")).toBe("Expand song");
  });
});
