# Song Overview & Analytics Dashboard — Design Spec

**Date:** 2026-05-01  
**Route:** `/lyric-lens/overview`  
**Scope:** New sub-page of Lyric Lens — a bird's-eye review/report view for a completed song. No editing, no AI stream, one optional AI call.

---

## 1. Rationale & Placement

The dashboard is a **review/report destination**, not a working tool. The user deliberately navigates here once a song is mostly finished to get a full picture. It is a sub-page under the Lyric Lens umbrella (same as RhymeSmith and Variant Forge) — a dedicated route with its own sidebar nav entry, not a tab inside the existing Lyric Lens editor.

Existing Lyric Lens features (Deconstructor, Connection Map, Cohesion Meter, Evolve) are per-line working tools and are left unchanged.

---

## 2. Route & Entry Points

| Entry point         | Mechanism                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------ |
| Sidebar nav         | New "Song Overview" link under the Lyric Lens group                                                          |
| Workspace song card | "View Overview" button → writes `OVERVIEW_LOAD_KEY` to `sessionStorage`, redirects to `/lyric-lens/overview` |
| Lyric Lens header   | "Overview" link visible when a song is loaded (optional, lower priority)                                     |

**Session storage key:** `lyric-loom-overview-load`  
**Payload shape:** `{ lyrics: string, songTitle?: string }`  
Same pattern as RhymeSmith (`lyric-loom-rhymesmith-load`).

The page also has a paste-directly textarea for users who arrive without a loaded song.

---

## 3. Analysis Library — `song-overview.ts`

Pure TypeScript, no network calls, no side effects. All functions are deterministic given the same `ParsedLyrics` + `rawLyrics` inputs. Re-uses `parseLyrics` from `lyric-parser.ts` and `lineSyllables` from `flow-analyzer.ts`. Lives at `artifacts/lyric-assistant/src/lib/song-overview.ts`.

### 3.1 Types

```ts
import type { ParsedLyrics, LyricSection } from "./lyric-parser";

export type NarrativeRole =
  | "Setup"
  | "Development"
  | "Emotional Peak"
  | "Perspective Shift"
  | "Resolution"
  | "Outro"
  | "Contrast";

export interface ArcSection {
  sectionId: string;
  sectionLabel: string;
  lineCount: number;
  role: NarrativeRole;
  rationale: string; // algorithmic placeholder or AI text
  source: "algorithmic" | "ai" | "user";
}

export interface NarrativeArc {
  sections: ArcSection[];
}

export interface MotifEntry {
  word: string;
  count: number;
  sections: string[]; // section labels where the word appears
}

export interface RhymeSchemeSection {
  sectionLabel: string;
  lines: {
    lineText: string;
    letter: string; // "A", "B", "C"…
    colorIndex: number; // 0–7, maps to palette
  }[];
  pattern: string; // e.g. "ABAB", "AABB", "free"
}

export interface RhymeSchemeMap {
  sections: RhymeSchemeSection[];
  overallDensity: number; // 0–100
  dominantPattern: string; // "ABAB" | "AABB" | "ABCB" | "free" | "mixed"
  anomalousSection: string | null; // label of section that breaks dominant pattern, or null
}

export interface GlobalStats {
  sectionCount: number;
  totalLines: number;
  totalWords: number;
  avgSyllablesPerLine: number;
  estimatedDurationSec: number;
  singabilityScore: number; // from analyzeSingability()
  singabilityLabel: string; // "Excellent" | "Good" | "Fair" | "Needs Work"
}

export interface SongOverview {
  globalStats: GlobalStats;
  motifs: MotifEntry[]; // top 8
  rhymeMap: RhymeSchemeMap;
  arc: NarrativeArc;
}
```

### 3.2 `buildSongOverview(parsed, rawLyrics)`

```ts
export function buildSongOverview(parsed: ParsedLyrics, rawLyrics: string): SongOverview;
```

Calls all four sub-functions and assembles the result. The page calls this inside a single `useMemo`.

### 3.3 `computeGlobalStats(parsed, rawLyrics)`

- `totalLines`: `parsed.totalLines`
- `totalWords`: sum of `line.text.match(/[a-zA-Z']+/g)?.length ?? 0` across all lines
- `avgSyllablesPerLine`: `totalSyllables / totalLines`, rounded to 1dp
- `estimatedDurationSec`: `Math.round(totalSyllables * 0.28)`
- `singabilityScore` / `singabilityLabel`: from `analyzeSingability(parsed, rawLyrics)` — re-uses the Singability Engine directly

### 3.4 `detectMotifs(parsed)`

1. Collect all words from all lines: lowercase, strip non-alpha, filter length ≤ 3
2. Apply stopword filter (set of ~60 common English words: "that", "with", "from", "they", "have", "been", "this", "your", "their", "when", "then", "what", "will", "just", "into", "like", "over", "some", "more", "than", "here", "there", "every", "never", etc.)
3. Build frequency map + section-presence map
4. Filter: frequency ≥ 2
5. Sort by frequency descending, take top 8
6. Return `MotifEntry[]`

### 3.5 `buildRhymeSchemeMap(parsed)`

**End-rhyme key extraction:** same as Singability Engine — last word of line, extract from last vowel cluster to end. Minimum 2 characters.

**Letter assignment (song-wide, consistent):**

- Maintain a `Map<rhymeKey, letter>` and a letter counter (`A`, `B`, `C`… up to `H`, then `?` for overflow)
- Process sections in order; within each section process lines in order
- A rhyme key that has appeared anywhere in the song already gets the same letter
- New rhyme keys get the next unused letter
- `colorIndex` = letter char code minus 65 (A=0, B=1, … H=7), capped at 7. Lines whose rhyme key is too short to assign a letter (< 2 chars) get `letter = "?"` and `colorIndex = -1` — rendered as a grey chip.

**Pattern detection per section:**

- 2 lines: `AA` or `AB`
- 4 lines: detect ABAB, AABB, ABCB, AAAA — if none match, `"free"`
- Other lengths: scan for any adjacent pair match → `"mixed"` or `"free"`

**Overall density:**

- Count pairs of lines in the whole song whose end-rhyme keys match
- `density = Math.min(100, Math.round((matchPairs / maxPairs) * 100))`
- `maxPairs = n * (n-1) / 2` where n = total lines

**Dominant pattern:** most common section pattern across all sections; tie goes to more complex pattern.

**Anomalous section:** the one section (if any) whose pattern differs from the dominant pattern when ≥ 3 sections share the dominant.

### 3.6 `inferNarrativeArc(parsed)`

Algorithmic role assignment — runs instantly on page load before any AI call.

```
Rules (applied in order, first match wins):
  section.type === "intro"                                          → Setup
  section.type === "outro"                                          → Outro
  section.type === "bridge"                                         → Perspective Shift
  section.type === "prechorus"                                      → Development
  section.type === "chorus" AND first section of type "chorus"      → Emotional Peak
  section.type === "chorus" AND last section of type "chorus"       → Resolution
  section.type === "chorus"                                         → Emotional Peak
  section.type === "verse" AND first section overall (index 0)      → Setup
  section.type === "verse" AND last section overall                  → Development
  section.type === "verse"                                          → Development
  fallback                                                          → Contrast
```

"First/last section of type X" means first/last occurrence of that `section.type` in the `parsed.sections` array. "First/last section overall" means index 0 or `parsed.sections.length - 1`.

Rationale text for algorithmic assignments is a short fixed string per role:  
e.g. Setup → `"Opens the song, establishes context."`, Emotional Peak → `"Recurring hook — the song's emotional centre."` etc.

---

## 4. Dashboard Page — `song-overview.tsx`

**State:**

- `lyrics: string` — raw lyrics string (from session storage or textarea paste)
- `songTitle: string | undefined`
- `arc: ArcSection[]` — starts from `buildSongOverview().arc.sections`, mutated by AI result or user overrides
- `arcLoading: boolean` — true while AI call is in flight
- `arcError: string | null`

**Memos:**

```ts
const parsed = useMemo(() => (lyrics.trim() ? parseLyrics(lyrics) : null), [lyrics]);
const overview = useMemo(
  () => (parsed ? buildSongOverview(parsed, lyrics) : null),
  [parsed, lyrics],
);
```

Arc is initialised from `overview.arc.sections` in a `useEffect` keyed on `overview`.

**"Analyse Arc" button handler:**

1. Set `arcLoading = true`, `arcError = null`
2. POST `/api/overview/arc` with `{ sections: arc.map(s => ({ id, label, lines: [...] })) }`
3. On success: merge returned roles + rationales into `arc` state, set `source = "ai"` for each
4. On error: set `arcError`, keep existing algorithmic roles

**Role override:** clicking a role badge on an arc card opens a `<select>` with all 7 roles. On change: update that card's `role`, set `source = "user"`.

---

## 5. Components

### 5.1 `narrative-arc-panel.tsx`

Props: `sections: ArcSection[], loading: boolean, error: string | null, onRoleChange: (sectionId, role) => void`

Renders a horizontal scrollable flow:

- Each section is a card: label (bold), role badge (colour-coded), rationale text (italic, muted), line count chip
- Cards connected by a thin gradient line (left → right, matching arc direction)
- Role badge colours: Setup=blue, Development=violet, Emotional Peak=rose, Perspective Shift=amber, Resolution=emerald, Outro=muted, Contrast=orange
- Clicking a role badge → inline `<select>` dropdown
- `loading`: shimmer animation on rationale text slots
- `error`: small warning banner below the flow

### 5.2 `rhyme-scheme-map.tsx`

Props: `rhymeMap: RhymeSchemeMap`

**Letter chip palette** (8 colours, dark-mode tuned):

```
A=violet, B=amber, C=teal, D=rose, E=blue, F=orange, G=emerald, H=pink
```

Unknown/overflow → grey chip with `?`.

Renders:

- Per section: section label (small, muted) + row of chips. Each chip shows the letter, filled with the colour at 80% opacity.
- Hovering a chip shows a tooltip: last word of that line
- Below all sections: three summary stat badges — `Rhyme density: 72%` · `Dominant pattern: ABAB` · `[Section] breaks the pattern` (only if anomalous section detected)

### 5.3 Motifs widget (inline in page, not a separate file)

Simple list inside a card. Each row:

- Word (bold)
- Count badge (`×4`)
- Frequency bar (relative width, violet fill)
- Section pills (small rounded badges, one per section where word appears)

### 5.4 Global Stats widget (inline in page)

2×3 grid of stat tiles. Each tile: label (small, muted uppercase) + value (large, bold). Singability tile uses the score colour from the Singability Engine bands.

---

## 6. API Route — `POST /api/overview/arc`

**File:** `artifacts/api-server/src/routes/overview.ts`

**Request body:**

```ts
{
  sections: Array<{
    id: string;
    label: string;
    lines: string[]; // line texts
  }>;
}
```

**Prompt strategy:** Send all sections with their line content in a single prompt. Ask Moonshot (`kimi-k2-5`) to assign one `NarrativeRole` and one sentence of rationale to each section. Return structured JSON.

**Response:** `{ sections: Array<{ id: string, role: NarrativeRole, rationale: string }> }`

**Error handling:** if AI returns malformed JSON or missing sections, return 422 with `{ error: "parse_failed" }`. Client keeps algorithmic roles and shows the error banner.

**Auth:** Clerk bearer token required (same pattern as `/api/rhymesmith`).

**Validation:** body validated with Zod: sections array, min 1, max 30; each section has id (string), label (string), lines (string array, max 50).

---

## 7. File Manifest

**New files:**

| Path                                                               | Description         |
| ------------------------------------------------------------------ | ------------------- |
| `artifacts/lyric-assistant/src/lib/song-overview.ts`               | Analysis library    |
| `artifacts/lyric-assistant/src/pages/song-overview.tsx`            | Dashboard page      |
| `artifacts/lyric-assistant/src/components/narrative-arc-panel.tsx` | Arc flow component  |
| `artifacts/lyric-assistant/src/components/rhyme-scheme-map.tsx`    | Rhyme map component |
| `artifacts/api-server/src/routes/overview.ts`                      | AI arc route        |

**Modified files:**

| Path                                                                  | Change                                |
| --------------------------------------------------------------------- | ------------------------------------- |
| `artifacts/lyric-assistant/src/App.tsx`                               | Add lazy route `/lyric-lens/overview` |
| `artifacts/lyric-assistant/src/components/layout.tsx`                 | Add "Song Overview" sidebar nav link  |
| `artifacts/lyric-assistant/src/components/workspace/SongCardFull.tsx` | Add "View Overview" button            |
| `artifacts/api-server/src/routes/index.ts`                            | Register `/api/overview` router       |

---

## 8. Out of Scope (v1)

- Persisting arc role overrides to the database
- Export/share the overview as PDF or image
- Comparing two songs side-by-side
- AI analysis of motifs or rhyme patterns (motifs and rhyme map are purely algorithmic)
- Deep-linking to a specific section in Lyric Lens from the arc cards
