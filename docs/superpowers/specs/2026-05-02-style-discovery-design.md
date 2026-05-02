# Style Discovery — Design Spec

**Date:** 2026-05-02
**Status:** Approved for implementation

---

## Overview

Style Discovery is a new Lyric Lens tool that recommends terms from the Music Terms Database matched to a song's current style keywords and lyrics. Users can click any suggestion to instantly add it to their song's `keywordStyles` field, expanding the song's Suno identity with new subgenres, moods, instruments, production styles, and more.

---

## Placement

New child route: `/lyric-lens/style-discovery`

Added to `PROTECTED_ROUTE_CONFIG` and `navItems` alongside the existing Lyric Lens tools (RhymeSmith, Variant Forge, Song Overview). Page component lives at:

```
artifacts/lyric-assistant/src/pages/lyric-lens/style-discovery.tsx
```

A new API route handles all server-side scoring:

```
POST /api/style-discovery/suggest
```

---

## Song Context

The page reads the currently active song from the shared Studio Session context (or localStorage fallback). If no song is active:

- An inline song picker is shown at the top of the page, pulling from the user's saved songs list via the existing songs API.
- No empty error state — the picker replaces it gracefully.
- Once a song is selected via the picker, it becomes the active context for the page.

---

## Data Flow

### Request

```ts
POST / api / style - discovery / suggest;
{
  songId: string;
  keywordStyles: string; // current comma-separated Suno style tags
  lyrics: string; // full song lyrics text
}
```

The authenticated user's `defaultGenre` setting is read server-side from their settings record — it does not need to be sent by the client.

### Scoring

Every term in the Music Terms Database (all tiers, all element types, all sub-elements — the full ~5,386 term corpus) is scored against three signals:

| Signal                               | Weight                     |
| ------------------------------------ | -------------------------- |
| Token overlap with `keywordStyles`   | 60%                        |
| Token/semantic overlap with `lyrics` | 40%                        |
| Genre affinity boost (additive)      | +15% on top score if match |

**Genre affinity boost:** Applied when the user has a `defaultGenre` set (i.e. not "none"). Terms whose keyword text or `elementType` (Genre, Style, Blended Music) relates to one of the user's preferred genres receive a +15% boost added to their base relevance score. If the user has no genre preference set, the boost is skipped entirely and the two-signal scoring applies.

**Active terms:** Terms whose keyword text already appears in `keywordStyles` are flagged `active: true` in the response. They are not excluded — they are shown in the UI in their active state.

### Response

```ts
{
  terms: Array<{
    id: number;
    keyword: string;
    tier: 1 | 2 | 3 | 4;
    elementType: string;
    subElement: string | null;
    score: number; // 0–1 normalised relevance
    active: boolean; // already in keywordStyles
    genreBoosted: boolean; // received genre affinity boost
  }>;
}
```

All terms are returned sorted by score descending. Filtering and grouping happen client-side — no pagination, no cap.

---

## UI Layout

### Top Bar

- Song title displayed prominently with a "Change song" button beside it.
- Current `keywordStyles` rendered as read-only chips in a scrollable row — so the user can see their existing style identity at a glance.
- A "Apply removals" button appears here whenever there are pending removals staged (see Removal below). Hidden otherwise.

### Top Picks Strip

- 12–16 highest-scored terms displayed as chips in a horizontal scrollable strip at the top of the content area, above the section browser.
- Terms that received a genre affinity boost carry a small "Matches your genre" label.
- Active terms in this strip appear with strikethrough+muted styling if staged for removal.
- Strip is labelled: **"Top Picks — based on your song's style and lyrics"**

### Browse by Element Type

12 collapsible sections, one per Element Type, in this order:

1. Genre
2. Style
3. Mood
4. Instrumentation
5. Vocal Elements
6. Production
7. Rhythm
8. Blended Music
9. Era
10. Lyrical Composition
11. Song Structure
12. Other

Each section:

- Shows terms sorted by relevance score descending.
- Has a Tier filter (All / Tier 1 Genre & Style / Tier 2 Mood & Texture / Tier 3 Technical / Tier 4 Other) scoped to that section.
- Each term chip shows a sub-element badge (e.g. "Instrument", "Vocal Technique", "Fusion") where `subElement` is not null.
- Sections with zero matching terms are collapsed by default and marked "No matches for this song".

### Page-Level Search

A search input at the top of the content area (below the Top Picks strip) filters all terms client-side in real-time across all sections simultaneously. Typing narrows both the section lists and the Top Picks strip. Clearing the search restores the full view.

### Loading & Empty States

- On initial load: skeleton chips in both the Top Picks strip and each section.
- If the song has no lyrics and no `keywordStyles`: a contextual prompt is shown — "Add some style keywords or lyrics in Studio to get personalised suggestions." The full database browse is still accessible below it (all terms visible, sorted alphabetically with no relevance scores).

---

## Term Chip Interaction

### Adding a term

- Clicking any non-active chip immediately appends its keyword to `keywordStyles` and saves (PATCH to the song's save endpoint).
- The chip transitions to the active state: checkmark icon, accent background.
- The Top Bar's `keywordStyles` row updates to reflect the new term.
- A fresh suggestion call is triggered in the background — the panel refreshes subtly (no full reload) to re-score based on the updated context.

### Staged removal of active terms

- Clicking an active chip (one already in `keywordStyles`) does **not** remove it immediately.
- The chip enters **pending removal** state: text struck through, chip dimmed, small undo icon on hover.
- Clicking it again cancels the pending removal and restores the chip to its normal active state.
- Pending removals are committed (the terms are removed from `keywordStyles` and saved) when:
  - The user clicks "Apply removals" in the top bar, or
  - The user navigates away from the page or changes songs (auto-commit).
- The "Apply removals" button in the top bar shows a count badge: "Apply removals (3)".

---

## Genre Setting Integration

The user's `defaultGenre` setting (set in the Settings page, supports multiple genre selections and a custom free-text entry) feeds into the server-side scoring as an additive genre affinity boost.

- If `defaultGenre` is "none" or unset: boost is not applied. No genre-related labels appear.
- If set: matching terms are boosted and labelled "Matches your genre" in the Top Picks strip.
- The user does not need to do anything — the integration is automatic.

---

## API Route

### `POST /api/style-discovery/suggest`

**Auth:** required (Clerk session)

**Request body:**

```ts
{
  songId: string;
  keywordStyles: string;
  lyrics: string;
}
```

**Steps:**

1. Verify the song belongs to the authenticated user.
2. Read user's `defaultGenre` from their settings record.
3. Tokenise `keywordStyles` and `lyrics` (lowercase, strip punctuation, split on whitespace and commas).
4. Load all terms from the Music Terms Database.
5. Score each term: base = 0.6 × keywordStylesOverlap + 0.4 × lyricsOverlap. Apply genre affinity boost (+15% additive) where applicable.
6. Attach `active: true` to terms whose keyword appears in `keywordStyles`.
7. Return all terms sorted by score descending with full taxonomy metadata.

**Error cases:**

- 404 if `songId` does not belong to the authenticated user.
- 400 if request body is malformed.

---

## Files Affected

| File                                                                 | Change                                                        |
| -------------------------------------------------------------------- | ------------------------------------------------------------- |
| `artifacts/lyric-assistant/src/pages/lyric-lens/style-discovery.tsx` | **New** — full page component                                 |
| `artifacts/lyric-assistant/src/lib/app-routes.ts`                    | Add `/lyric-lens/style-discovery` to `PROTECTED_ROUTE_CONFIG` |
| `artifacts/lyric-assistant/src/lib/nav-items.ts`                     | Add "Style Discovery" nav entry under Lyric Lens group        |
| `artifacts/api-server/src/routes/style-discovery.ts`                 | **New** — `POST /api/style-discovery/suggest` handler         |
| `artifacts/api-server/src/index.ts`                                  | Register new route                                            |
| `packages/api-client` (or equivalent)                                | Add generated/typed client hook for the new endpoint          |

---

## Out of Scope

- AI-generated explanations of why a term is suggested (future).
- Saving a custom "style preset" collection from discoveries (future).
- Sharing discoveries with other users (future).
- Real semantic embedding-based matching (current implementation uses token overlap; embeddings can replace this later without changing the UI contract).
