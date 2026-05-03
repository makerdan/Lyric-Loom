/**
 * Single source of truth for the "open this song in Studio" handoff.
 *
 * Producers (Song Library cards, Song Overview, Lyric Lens, etc.) call
 * `setStudioLoadPayload` to stash a payload in `sessionStorage` and then
 * navigate to /studio. The Studio page calls `peekStudioLoadPayload` to
 * inspect without consuming and `consumeStudioLoadPayload` once on mount
 * to read+clear.
 */

export const STUDIO_LOAD_KEY = "lyric-loom-studio-load";
export const STUDIO_BRANCH_KEY = "lyric-loom-studio-branch";

export type StudioLoadPayload = {
  id?: number;
  songTitle: string;
  keywordStyles: string;
  styleDescription: string;
  lyrics: string;
  notes: string;
  excludeStyles?: string;
};

/**
 * Stash a payload for Studio to pick up on its next mount. Optionally also
 * sets the active branch id (used when opening a specific branch from the
 * Branches modal). Pass `branchId: null` to clear any prior branch hint.
 */
export function setStudioLoadPayload(
  payload: StudioLoadPayload,
  options: { branchId?: number | null } = {},
): void {
  try {
    sessionStorage.setItem(STUDIO_LOAD_KEY, JSON.stringify(payload));
    if (options.branchId === undefined || options.branchId === null) {
      sessionStorage.removeItem(STUDIO_BRANCH_KEY);
    } else {
      sessionStorage.setItem(STUDIO_BRANCH_KEY, String(options.branchId));
    }
  } catch {
    // sessionStorage unavailable / quota exceeded — handoff silently fails;
    // the destination page will just open without the preloaded song.
  }
}

/** Read the pending payload without removing it. */
export function peekStudioLoadPayload(): StudioLoadPayload | null {
  try {
    const raw = sessionStorage.getItem(STUDIO_LOAD_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as StudioLoadPayload;
  } catch {
    return null;
  }
}

/** Read AND remove the pending payload (Studio mount handoff). */
export function consumeStudioLoadPayload(): StudioLoadPayload | null {
  const payload = peekStudioLoadPayload();
  try {
    sessionStorage.removeItem(STUDIO_LOAD_KEY);
  } catch {}
  return payload;
}
