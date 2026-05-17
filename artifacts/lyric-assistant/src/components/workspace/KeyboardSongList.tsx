import { useState, useRef } from "react";
import type { SavedSongSummary } from "@workspace/api-client-react";

/**
 * Keyboard-navigable flat list of songs used by the Starred, Recently
 * Opened, and Unfiled sections of the workspace page. Mirrors the
 * song-treeitem keyboard contract that FolderTree provides for songs
 * nested inside folders (task #347):
 *
 *   - Each song is wrapped in role="listitem" with a roving tabindex
 *     so Tab lands on exactly one item per list.
 *   - ArrowDown / ArrowUp move focus between sibling listitems in the
 *     same list. Home / End jump to the first / last item.
 *   - Enter or Space activates the song card's expand/collapse toggle
 *     (the button with aria-label "Expand song" / "Collapse song"),
 *     so keyboard users can open a card without reaching for the mouse.
 *   - Section headings continue to use a native <button>, which is
 *     reachable via Tab and toggles on Enter/Space natively.
 *   - Ctrl+X marks the focused song as cut (task #1001).
 */
export function KeyboardSongList({
  songs,
  renderSong,
  folderIdOf,
  ariaLabel,
  cutItemId,
  onCut,
  announceRef,
}: {
  songs: SavedSongSummary[];
  renderSong: (song: SavedSongSummary, folderId: number | null) => React.ReactNode;
  folderIdOf: (song: SavedSongSummary) => number | null;
  ariaLabel: string;
  cutItemId?: { type: "song" | "folder"; id: number } | null;
  onCut?: (item: { type: "song"; id: number }) => void;
  announceRef?: React.MutableRefObject<((msg: string) => void) | null>;
}) {
  const [rovingId, setRovingId] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const effectiveRovingId = rovingId ?? songs[0]?.id ?? null;

  const getItems = (): HTMLElement[] =>
    Array.from(
      containerRef.current?.querySelectorAll<HTMLElement>(':scope > [role="listitem"]') ?? [],
    );

  const handleKeyDown = (e: React.KeyboardEvent, song: SavedSongSummary) => {
    // Only act when the listitem wrapper itself is focused. If the user
    // is on an inner control (Star, Edit, More-actions, links, the
    // expand toggle, etc.), let the native control handle Enter/Space
    // and let arrows pass through. Without this guard, pressing Enter
    // on the favorite button would be hijacked into expanding the card.
    if (e.target !== e.currentTarget) return;

    // Ctrl+X — mark this song as cut so it can be pasted into a folder
    // via Ctrl+V on a folder treeitem in the FolderTree (task #1001).
    if ((e.ctrlKey || e.metaKey) && e.key === "x") {
      e.preventDefault();
      e.stopPropagation();
      onCut?.({ type: "song", id: song.id });
      announceRef?.current?.(`${song.songTitle.split("\n")[0] || "Song"} ready to paste`);
      return;
    }

    const NAV_KEYS = new Set(["ArrowDown", "ArrowUp", "Enter", " ", "Home", "End"]);
    if (!NAV_KEYS.has(e.key)) return;
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    const all = getItems();
    const idx = all.indexOf(el);
    if (e.key === "ArrowDown") {
      if (idx >= 0 && idx < all.length - 1) all[idx + 1].focus();
    } else if (e.key === "ArrowUp") {
      if (idx > 0) all[idx - 1].focus();
    } else if (e.key === "Home") {
      all[0]?.focus();
    } else if (e.key === "End") {
      all[all.length - 1]?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      const toggle = el.querySelector<HTMLElement>(
        '[aria-label="Expand song"], [aria-label="Collapse song"]',
      );
      if (toggle) {
        toggle.click();
      } else {
        const first = el.querySelector<HTMLElement>("button, a, [role='button']");
        first?.click();
      }
    }
  };

  return (
    <div ref={containerRef} role="list" aria-label={ariaLabel} className="space-y-1.5 pl-5">
      {songs.map((song) => {
        const isCut = cutItemId?.type === "song" && cutItemId.id === song.id;
        return (
          <div
            key={song.id}
            role="listitem"
            tabIndex={song.id === effectiveRovingId ? 0 : -1}
            onFocus={(e) => {
              if (e.target === e.currentTarget) setRovingId(song.id);
            }}
            onKeyDown={(e) => handleKeyDown(e, song)}
            className={`outline-none${isCut ? " opacity-50" : ""}`}
          >
            {renderSong(song, folderIdOf(song))}
          </div>
        );
      })}
    </div>
  );
}
