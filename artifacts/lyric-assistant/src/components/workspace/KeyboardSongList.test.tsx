import { describe, test, expect, vi, beforeEach } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import type { SavedSongSummary } from "@workspace/api-client-react";
import { KeyboardSongList } from "./KeyboardSongList";

/**
 * Regression coverage for task #434: songs in the Starred / Recently
 * Opened / Unfiled sections of the workspace page render through
 * KeyboardSongList, which mirrors the song-treeitem keyboard contract
 * established by FolderTree (task #347):
 *
 *   1. Each song is wrapped in role="listitem" with a roving tabindex.
 *   2. ArrowDown / ArrowUp move focus between sibling listitems.
 *   3. Home / End jump to the first / last listitem.
 *   4. Enter / Space activate the song's expand/collapse toggle button
 *      (aria-label="Expand song" / "Collapse song"), so keyboard users
 *      can open a card without a mouse.
 */

function makeSong(id: number, overrides: Partial<SavedSongSummary> = {}): SavedSongSummary {
  return {
    id,
    songTitle: `Song ${id}`,
    snippet: "",
    keywordStyles: "",
    styleDescription: "",
    notes: "",
    excludeStyles: "",
    createdAt: "2025-01-01T00:00:00.000Z",
    folderId: null,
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
    ...overrides,
  };
}

/**
 * Minimal song row that exposes both the "Expand song" toggle (so we
 * can exercise the Enter/Space branch in KeyboardSongList) and the
 * song title for easy querying. Mirrors the contract that SongCardFull
 * provides in production.
 */
function TestSongRow({ song }: { song: SavedSongSummary }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div data-testid={`row-${song.id}`}>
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

function renderList(songs: SavedSongSummary[], ariaLabel = "Starred songs") {
  return render(
    <KeyboardSongList
      songs={songs}
      renderSong={(song) => <TestSongRow song={song} />}
      folderIdOf={(s) => s.folderId}
      ariaLabel={ariaLabel}
    />,
  );
}

function listitemFor(node: Element): HTMLElement {
  const item = node.closest('[role="listitem"]');
  if (!item) throw new Error("No enclosing listitem found");
  return item as HTMLElement;
}

describe("KeyboardSongList — flat-section keyboard navigation (task #434)", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  test("renders songs as listitems inside an aria-labeled list", () => {
    const songs = [makeSong(1, { songTitle: "Alpha" }), makeSong(2, { songTitle: "Beta" })];
    renderList(songs, "Starred songs");

    const list = screen.getByRole("list", { name: "Starred songs" });
    const items = list.querySelectorAll<HTMLElement>(':scope > [role="listitem"]');
    expect(items.length).toBe(2);
  });

  test("only the first item is in the tab order; focusing another moves the rover", () => {
    const songs = [makeSong(1, { songTitle: "Alpha" }), makeSong(2, { songTitle: "Beta" })];
    renderList(songs);

    const first = listitemFor(screen.getByText("Alpha"));
    const second = listitemFor(screen.getByText("Beta"));
    expect(first.tabIndex).toBe(0);
    expect(second.tabIndex).toBe(-1);

    act(() => second.focus());
    expect(first.tabIndex).toBe(-1);
    expect(second.tabIndex).toBe(0);
  });

  test("ArrowDown / ArrowUp / Home / End move focus between sibling listitems", () => {
    const songs = [
      makeSong(1, { songTitle: "Row A" }),
      makeSong(2, { songTitle: "Row B" }),
      makeSong(3, { songTitle: "Row C" }),
    ];
    renderList(songs);

    const a = listitemFor(screen.getByText("Row A"));
    const b = listitemFor(screen.getByText("Row B"));
    const c = listitemFor(screen.getByText("Row C"));

    act(() => a.focus());
    expect(document.activeElement).toBe(a);

    fireEvent.keyDown(a, { key: "ArrowDown" });
    expect(document.activeElement).toBe(b);

    fireEvent.keyDown(b, { key: "ArrowDown" });
    expect(document.activeElement).toBe(c);

    // Already on the last item; focus should stay put.
    fireEvent.keyDown(c, { key: "ArrowDown" });
    expect(document.activeElement).toBe(c);

    fireEvent.keyDown(c, { key: "ArrowUp" });
    expect(document.activeElement).toBe(b);

    // Already on the first item from b -> a -> a (no wrap).
    fireEvent.keyDown(b, { key: "ArrowUp" });
    expect(document.activeElement).toBe(a);
    fireEvent.keyDown(a, { key: "ArrowUp" });
    expect(document.activeElement).toBe(a);

    fireEvent.keyDown(a, { key: "End" });
    expect(document.activeElement).toBe(c);

    fireEvent.keyDown(c, { key: "Home" });
    expect(document.activeElement).toBe(a);
  });

  test("Enter and Space activate the song's expand/collapse toggle", () => {
    const songs = [makeSong(1, { songTitle: "Expandable" })];
    renderList(songs);

    const item = listitemFor(screen.getByText("Expandable"));
    const toggle = () =>
      item.querySelector<HTMLButtonElement>(
        '[aria-label="Expand song"], [aria-label="Collapse song"]',
      )!;

    expect(toggle().getAttribute("aria-label")).toBe("Expand song");

    act(() => item.focus());
    fireEvent.keyDown(item, { key: "Enter" });
    expect(toggle().getAttribute("aria-label")).toBe("Collapse song");

    fireEvent.keyDown(item, { key: " " });
    expect(toggle().getAttribute("aria-label")).toBe("Expand song");
  });

  test("Enter on a descendant button activates that button, not the card toggle (regression)", () => {
    // SongCardFull contains many inner buttons (Star, Edit, More actions,
    // Open in Studio, Delete, etc.). The listitem wrapper must NOT
    // hijack Enter/Space when focus is on one of those inner controls.
    function RowWithChildButton({ song }: { song: SavedSongSummary }) {
      const [expanded, setExpanded] = useState(false);
      const [starClicks, setStarClicks] = useState(0);
      return (
        <div data-testid={`row-${song.id}`}>
          <button
            type="button"
            aria-label={expanded ? "Collapse song" : "Expand song"}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? "-" : "+"}
          </button>
          <button
            type="button"
            aria-label="Star"
            data-testid="star-btn"
            data-clicks={starClicks}
            onClick={() => setStarClicks((n) => n + 1)}
          >
            star
          </button>
          <span>{song.songTitle}</span>
        </div>
      );
    }

    const songs = [makeSong(1, { songTitle: "WithChild" })];
    render(
      <KeyboardSongList
        songs={songs}
        renderSong={(song) => <RowWithChildButton song={song} />}
        folderIdOf={(s) => s.folderId}
        ariaLabel="Starred songs"
      />,
    );

    const item = listitemFor(screen.getByText("WithChild"));
    const star = screen.getByTestId("star-btn") as HTMLButtonElement;
    const toggle = () =>
      item.querySelector<HTMLButtonElement>(
        '[aria-label="Expand song"], [aria-label="Collapse song"]',
      )!;

    expect(toggle().getAttribute("aria-label")).toBe("Expand song");
    expect(star.getAttribute("data-clicks")).toBe("0");

    // Focus the inner star button and press Enter. The listitem handler
    // must NOT preventDefault or activate the card toggle.
    act(() => star.focus());
    const enterEvent = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    star.dispatchEvent(enterEvent);
    expect(enterEvent.defaultPrevented).toBe(false);
    // The card expand toggle must remain in the "Expand" state — the
    // listitem handler must NOT have clicked it.
    expect(toggle().getAttribute("aria-label")).toBe("Expand song");

    // ArrowDown on a descendant must also pass through (not be hijacked).
    const arrowEvent = new KeyboardEvent("keydown", {
      key: "ArrowDown",
      bubbles: true,
      cancelable: true,
    });
    star.dispatchEvent(arrowEvent);
    expect(arrowEvent.defaultPrevented).toBe(false);
  });

  test("non-navigation keys are not preventDefault'd (do not interfere with typing)", () => {
    const songs = [makeSong(1)];
    renderList(songs);

    const item = listitemFor(screen.getByText("Song 1"));
    act(() => item.focus());

    const event = new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true });
    item.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Cut-and-paste support — task #1001                                   */
/* ------------------------------------------------------------------ */

/**
 * Harness that wires onCut + announceRef so we can exercise Ctrl+X on a
 * song that lives in a KeyboardSongList (Unfiled / Starred / Recent).
 */
function CutHarness({
  songs,
  cutItemId,
  onCut,
  announceRef,
}: {
  songs: SavedSongSummary[];
  cutItemId?: { type: "song" | "folder"; id: number } | null;
  onCut?: (item: { type: "song"; id: number }) => void;
  announceRef?: React.MutableRefObject<((msg: string) => void) | null>;
}) {
  return (
    <KeyboardSongList
      songs={songs}
      renderSong={(song) => <TestSongRow song={song} />}
      folderIdOf={(s) => s.folderId}
      ariaLabel="Unfiled songs"
      cutItemId={cutItemId}
      onCut={onCut}
      announceRef={announceRef}
    />
  );
}

describe("KeyboardSongList — keyboard cut (task #1001)", () => {
  let onCutMock: ReturnType<typeof vi.fn>;
  let announceMock: ReturnType<typeof vi.fn>;
  let announceRef: React.MutableRefObject<((msg: string) => void) | null>;

  beforeEach(() => {
    onCutMock = vi.fn();
    announceMock = vi.fn();
    announceRef = { current: announceMock };
  });

  test("Ctrl+X on a focused listitem calls onCut with the correct song id", () => {
    const song = makeSong(7, { songTitle: "Unfiled Track" });
    render(<CutHarness songs={[song]} onCut={onCutMock} announceRef={announceRef} />);

    const item = listitemFor(screen.getByText("Unfiled Track"));
    act(() => item.focus());
    fireEvent.keyDown(item, { key: "x", ctrlKey: true });

    expect(onCutMock).toHaveBeenCalledOnce();
    expect(onCutMock).toHaveBeenCalledWith({ type: "song", id: 7 });
  });

  test("Ctrl+X announces the song title", () => {
    const song = makeSong(8, { songTitle: "My Song" });
    render(<CutHarness songs={[song]} onCut={onCutMock} announceRef={announceRef} />);

    const item = listitemFor(screen.getByText("My Song"));
    act(() => item.focus());
    fireEvent.keyDown(item, { key: "x", ctrlKey: true });

    expect(announceMock).toHaveBeenCalledOnce();
    expect(announceMock).toHaveBeenCalledWith("My Song ready to paste");
  });

  test("cut song listitem receives opacity-50 class", () => {
    const song = makeSong(9, { songTitle: "Dim Song" });
    render(
      <CutHarness songs={[song]} cutItemId={{ type: "song", id: 9 }} announceRef={announceRef} />,
    );

    const item = listitemFor(screen.getByText("Dim Song"));
    expect(item.className).toContain("opacity-50");
  });

  test("non-cut song listitem does not receive opacity-50 even when another song is cut", () => {
    const songs = [makeSong(10, { songTitle: "Cut Song" }), makeSong(11, { songTitle: "Safe" })];
    render(
      <CutHarness songs={songs} cutItemId={{ type: "song", id: 10 }} announceRef={announceRef} />,
    );

    const cutItem = listitemFor(screen.getByText("Cut Song"));
    const safeItem = listitemFor(screen.getByText("Safe"));
    expect(cutItem.className).toContain("opacity-50");
    expect(safeItem.className).not.toContain("opacity-50");
  });

  test("Ctrl+X on a descendant inner button does not call onCut (guard holds)", () => {
    function RowWithInnerButton({ song }: { song: SavedSongSummary }) {
      return (
        <div>
          <button type="button" aria-label="inner">
            inner
          </button>
          <span>{song.songTitle}</span>
        </div>
      );
    }
    const song = makeSong(12, { songTitle: "Inner Song" });
    render(
      <KeyboardSongList
        songs={[song]}
        renderSong={(s) => <RowWithInnerButton song={s} />}
        folderIdOf={(s) => s.folderId}
        ariaLabel="Unfiled songs"
        onCut={onCutMock}
        announceRef={announceRef}
      />,
    );

    const innerBtn = screen.getByRole("button", { name: "inner" });
    act(() => innerBtn.focus());
    // Ctrl+X bubbles up to the listitem but target !== currentTarget → guard fires.
    fireEvent.keyDown(innerBtn, { key: "x", ctrlKey: true });

    expect(onCutMock).not.toHaveBeenCalled();
  });

  test("plain 'x' without Ctrl does not call onCut", () => {
    const song = makeSong(13, { songTitle: "Plain X Song" });
    render(<CutHarness songs={[song]} onCut={onCutMock} announceRef={announceRef} />);

    const item = listitemFor(screen.getByText("Plain X Song"));
    act(() => item.focus());
    fireEvent.keyDown(item, { key: "x" });

    expect(onCutMock).not.toHaveBeenCalled();
  });
});
