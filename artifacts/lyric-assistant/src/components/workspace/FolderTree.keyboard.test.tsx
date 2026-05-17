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
    originalFolderName: null,
    branchCount: 0,
    explainerGeneratedAt: null,
    sunoUrls: [],
    isIdea: false,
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

const EXPAND_KEY = "lyric-loom-folder-expand";

// ---------------------------------------------------------------------------
// Folder keyboard navigation tests (task #558)
// ---------------------------------------------------------------------------

/**
 * A harness variant dedicated to folder–to–folder navigation tests.
 * Unlike the song harness below, it does NOT auto-expand all folders via
 * expandAll so individual tests can control which folders are open by
 * pre-seeding sessionStorage before rendering.
 */
function FolderHarness({
  folders,
  songs = [],
  onFolderDelete = vi.fn(),
  announceRef,
  expandAll = 0,
}: {
  folders: Folder[];
  songs?: SavedSongSummary[];
  onFolderDelete?: (f: Folder) => void;
  announceRef: React.RefObject<((msg: string) => void) | null>;
  expandAll?: number;
}) {
  return (
    <FolderTree
      folders={folders}
      songs={songs}
      renderSong={(song) => <TestSongRow song={song} />}
      onFolderEdit={vi.fn()}
      onFolderDelete={onFolderDelete}
      onFolderMove={vi.fn()}
      onFolderExport={vi.fn()}
      collapseAll={0}
      expandAll={expandAll}
      announceRef={announceRef}
      cutItemId={null}
      onPaste={undefined}
    />
  );
}

function folderItem(name: string): HTMLElement {
  return screen.getByText(name).closest('[role="treeitem"]') as HTMLElement;
}

describe("FolderTree — folder keyboard navigation (regression for task #558)", () => {
  let announceMock: ReturnType<typeof vi.fn>;
  let onFolderDeleteMock: ReturnType<typeof vi.fn>;
  let announceRef: React.RefObject<((msg: string) => void) | null>;

  beforeEach(() => {
    sessionStorage.clear();
    announceMock = vi.fn();
    onFolderDeleteMock = vi.fn();
    announceRef = { current: announceMock };
  });

  test("ArrowDown / ArrowUp move focus between sibling root folders", () => {
    const folders = [makeFolder(1, "Alpha"), makeFolder(2, "Beta")];
    render(<FolderHarness folders={folders} announceRef={announceRef} />);

    const alpha = folderItem("Alpha");
    const beta = folderItem("Beta");

    act(() => alpha.focus());
    expect(document.activeElement).toBe(alpha);

    fireEvent.keyDown(alpha, { key: "ArrowDown" });
    expect(document.activeElement).toBe(beta);

    fireEvent.keyDown(beta, { key: "ArrowUp" });
    expect(document.activeElement).toBe(alpha);
  });

  test("ArrowDown from an open parent folder focuses its first child folder", () => {
    const parent = makeFolder(1, "Parent");
    const child = makeFolder(2, "Child", 1);
    sessionStorage.setItem(EXPAND_KEY, JSON.stringify({ 1: true }));
    render(<FolderHarness folders={[parent, child]} announceRef={announceRef} />);

    const parentItem = folderItem("Parent");
    const childItem = folderItem("Child");

    act(() => parentItem.focus());
    fireEvent.keyDown(parentItem, { key: "ArrowDown" });
    expect(document.activeElement).toBe(childItem);
  });

  test("ArrowUp from a child folder focuses its parent folder", () => {
    const parent = makeFolder(1, "Parent");
    const child = makeFolder(2, "Child", 1);
    sessionStorage.setItem(EXPAND_KEY, JSON.stringify({ 1: true }));
    render(<FolderHarness folders={[parent, child]} announceRef={announceRef} />);

    const parentItem = folderItem("Parent");
    const childItem = folderItem("Child");

    act(() => childItem.focus());
    fireEvent.keyDown(childItem, { key: "ArrowUp" });
    expect(document.activeElement).toBe(parentItem);
  });

  test("ArrowLeft on a collapsed child folder moves focus to its parent folder", () => {
    const parent = makeFolder(1, "ParentFolder");
    const child = makeFolder(2, "ChildFolder", 1);
    // Parent is expanded so the child is visible; child stays collapsed (default).
    sessionStorage.setItem(EXPAND_KEY, JSON.stringify({ 1: true }));
    render(<FolderHarness folders={[parent, child]} announceRef={announceRef} />);

    const parentItem = folderItem("ParentFolder");
    const childItem = folderItem("ChildFolder");

    act(() => childItem.focus());
    fireEvent.keyDown(childItem, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(parentItem);
    // No announce expected — the child was already collapsed.
    expect(announceMock).not.toHaveBeenCalled();
  });

  test("ArrowLeft on an open folder collapses it and announces", () => {
    const folder = makeFolder(1, "Collapsible");
    const inner = makeFolder(2, "Inner", 1);
    sessionStorage.setItem(EXPAND_KEY, JSON.stringify({ 1: true }));
    render(<FolderHarness folders={[folder, inner]} announceRef={announceRef} />);

    const item = folderItem("Collapsible");
    expect(item.getAttribute("aria-expanded")).toBe("true");

    act(() => item.focus());
    fireEvent.keyDown(item, { key: "ArrowLeft" });

    expect(item.getAttribute("aria-expanded")).toBe("false");
    expect(announceMock).toHaveBeenCalledOnce();
    expect(announceMock).toHaveBeenCalledWith("Collapsible collapsed");
  });

  test("Enter on a closed folder expands it and announces", () => {
    const folder = makeFolder(1, "Openable");
    const inner = makeFolder(2, "Inner", 1);
    // No sessionStorage seed → folder starts collapsed.
    render(<FolderHarness folders={[folder, inner]} announceRef={announceRef} />);

    const item = folderItem("Openable");
    expect(item.getAttribute("aria-expanded")).toBe("false");

    act(() => item.focus());
    fireEvent.keyDown(item, { key: "Enter" });

    expect(item.getAttribute("aria-expanded")).toBe("true");
    expect(announceMock).toHaveBeenCalledOnce();
    expect(announceMock).toHaveBeenCalledWith("Openable expanded");
  });

  test("Space on an open folder collapses it and announces", () => {
    const folder = makeFolder(1, "Toggleable");
    const inner = makeFolder(2, "Inner", 1);
    sessionStorage.setItem(EXPAND_KEY, JSON.stringify({ 1: true }));
    render(<FolderHarness folders={[folder, inner]} announceRef={announceRef} />);

    const item = folderItem("Toggleable");
    expect(item.getAttribute("aria-expanded")).toBe("true");

    act(() => item.focus());
    fireEvent.keyDown(item, { key: " " });

    expect(item.getAttribute("aria-expanded")).toBe("false");
    expect(announceMock).toHaveBeenCalledOnce();
    expect(announceMock).toHaveBeenCalledWith("Toggleable collapsed");
  });

  test("Delete calls onFolderDelete with the correct folder", () => {
    const folder = makeFolder(1, "Deletable");
    render(
      <FolderHarness
        folders={[folder]}
        onFolderDelete={onFolderDeleteMock}
        announceRef={announceRef}
      />,
    );

    const item = folderItem("Deletable");
    act(() => item.focus());
    fireEvent.keyDown(item, { key: "Delete" });

    expect(onFolderDeleteMock).toHaveBeenCalledOnce();
    expect(onFolderDeleteMock).toHaveBeenCalledWith(folder);
  });
});

// ---------------------------------------------------------------------------
// Song keyboard navigation tests (task #435, original suite)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Cut / Paste keyboard tests for song treeitems (task #1001)
// ---------------------------------------------------------------------------

/**
 * A harness that exposes onCut / onPaste callbacks and lets the caller
 * control cutItemId so we can test Ctrl+X and Ctrl+V on song rows.
 */
function CutPasteHarness({
  folders,
  songs,
  cutItemId = null,
  onCut = vi.fn(),
  onPaste = vi.fn(),
  announceRef,
}: {
  folders: Folder[];
  songs: SavedSongSummary[];
  cutItemId?: { type: "song" | "folder"; id: number } | null;
  onCut?: ReturnType<typeof vi.fn>;
  onPaste?: ReturnType<typeof vi.fn>;
  announceRef: React.RefObject<((msg: string) => void) | null>;
}) {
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
      expandAll={1}
      announceRef={announceRef}
      cutItemId={cutItemId}
      onCut={onCut}
      onPaste={onPaste}
    />
  );
}

describe("FolderTree — song cut / paste keyboard shortcuts (task #1001)", () => {
  let announceMock: ReturnType<typeof vi.fn>;
  let onCutMock: ReturnType<typeof vi.fn>;
  let onPasteMock: ReturnType<typeof vi.fn>;
  let announceRef: React.RefObject<((msg: string) => void) | null>;

  beforeEach(() => {
    sessionStorage.clear();
    announceMock = vi.fn();
    onCutMock = vi.fn();
    onPasteMock = vi.fn();
    announceRef = { current: announceMock };
  });

  test("Ctrl+X on a root song calls onCut with the song id", () => {
    const song = makeSong(10, null, "Root Song");
    render(
      <CutPasteHarness folders={[]} songs={[song]} onCut={onCutMock} announceRef={announceRef} />,
    );

    const songItem = treeitemFor(screen.getByText("Root Song"));
    act(() => songItem.focus());
    fireEvent.keyDown(songItem, { key: "x", ctrlKey: true });

    expect(onCutMock).toHaveBeenCalledOnce();
    expect(onCutMock).toHaveBeenCalledWith({ type: "song", id: 10 });
    expect(announceMock).toHaveBeenCalledOnce();
    expect(announceMock).toHaveBeenCalledWith("Root Song ready to paste");
  });

  test("Ctrl+V on a root song with a pending cut calls onPaste with null folderId", () => {
    const song = makeSong(10, null, "Root Song");
    const cutItem = { type: "song" as const, id: 99 };
    render(
      <CutPasteHarness
        folders={[]}
        songs={[song]}
        cutItemId={cutItem}
        onPaste={onPasteMock}
        announceRef={announceRef}
      />,
    );

    const songItem = treeitemFor(screen.getByText("Root Song"));
    act(() => songItem.focus());
    fireEvent.keyDown(songItem, { key: "v", ctrlKey: true });

    expect(onPasteMock).toHaveBeenCalledOnce();
    expect(onPasteMock).toHaveBeenCalledWith(null, cutItem);
    expect(announceMock).toHaveBeenCalledOnce();
    expect(announceMock).toHaveBeenCalledWith("Moved into Unfiled");
  });

  test("Ctrl+V on a root song without a pending cut does nothing", () => {
    const song = makeSong(10, null, "Root Song");
    render(
      <CutPasteHarness
        folders={[]}
        songs={[song]}
        cutItemId={null}
        onPaste={onPasteMock}
        announceRef={announceRef}
      />,
    );

    const songItem = treeitemFor(screen.getByText("Root Song"));
    act(() => songItem.focus());
    fireEvent.keyDown(songItem, { key: "v", ctrlKey: true });

    expect(onPasteMock).not.toHaveBeenCalled();
    expect(announceMock).not.toHaveBeenCalled();
  });

  test("Ctrl+V on a song inside a folder pastes into that folder", () => {
    const folder = makeFolder(1, "My Folder");
    const song = makeSong(10, 1, "Folder Song");
    const cutItem = { type: "song" as const, id: 99 };
    render(
      <CutPasteHarness
        folders={[folder]}
        songs={[song]}
        cutItemId={cutItem}
        onPaste={onPasteMock}
        announceRef={announceRef}
      />,
    );

    const songItem = treeitemFor(screen.getByText("Folder Song"));
    act(() => songItem.focus());
    fireEvent.keyDown(songItem, { key: "v", ctrlKey: true });

    expect(onPasteMock).toHaveBeenCalledOnce();
    expect(onPasteMock).toHaveBeenCalledWith(1, cutItem);
    expect(announceMock).toHaveBeenCalledOnce();
    expect(announceMock).toHaveBeenCalledWith("Moved into My Folder");
  });

  test("Ctrl+X on a song inside a folder calls onCut with the song id", () => {
    const folder = makeFolder(1, "My Folder");
    const song = makeSong(10, 1, "Folder Song");
    render(
      <CutPasteHarness
        folders={[folder]}
        songs={[song]}
        onCut={onCutMock}
        announceRef={announceRef}
      />,
    );

    const songItem = treeitemFor(screen.getByText("Folder Song"));
    act(() => songItem.focus());
    fireEvent.keyDown(songItem, { key: "x", ctrlKey: true });

    expect(onCutMock).toHaveBeenCalledOnce();
    expect(onCutMock).toHaveBeenCalledWith({ type: "song", id: 10 });
  });
});
