# Flow Analysis — Ambient Rhythm Integration

**Date:** 2026-04-30  
**Status:** Implemented  
**Scope:** Integrated into three existing workflows; no new panel or button.

---

## What It Does

Computes per-section syllable rhythm statistics from the parsed lyrics and surfaces them
unobtrusively inside the existing Lyric Lens, RhymeSmith, and Variant Forge workflows.

---

## Core Library (`lib/flow-analyzer.ts`)

### `lineSyllables(text: string): number`
Splits the line into words and sums `countSyllables(word)` (imported from `rhyme-engine.ts`).

### `SectionFlowData`
```ts
{
  sectionId: string;
  avgSyllables: number;   // section average, 1 decimal
  variance: number;       // std-dev, 1 decimal
  isConsistent: boolean;  // sd < 2.5
  outlierLineIds: Set<string>;
}
```

### `analyzeFlow(parsed: ParsedLyrics): Map<string, SectionFlowData>`
Iterates every section:
1. Computes per-line syllable counts via `lineSyllables`.
2. Calculates mean and std-dev.
3. Marks a line as an outlier when `|syl − avg| > max(sd × 1.3, 2)` AND the section has
   more than two lines (avoids false positives in tiny sections).
4. Returns a `Map<sectionId, SectionFlowData>`.

---

## Integration 1 — Lyric Lens line buttons

**Where:** `LyricLensPage`, section `.map → line .map`

- `flowData = useMemo(() => parsed ? analyzeFlow(parsed) : new Map(), [parsed])` is computed
  once whenever the parsed lyrics change.
- Every line button shows a tiny syllable count on the right-hand side:
  - Normal: `text-muted-foreground/25` (nearly invisible unless you look)
  - Outlier: `text-amber-400/60` with a tooltip showing `{syl} syl — section avg: {avg}`
- Every section header shows a muted `{n} off-rhythm` badge next to the **Forge** button when
  the section has one or more outlier lines.

---

## Integration 2 — Deconstructor Singability section

**Where:** `DeconstructorContent` component, Singability card

New optional props:
- `isRhythmOutlier?: boolean`
- `sectionAvgSyllables?: number`
- `onForge?: () => void`

When `isRhythmOutlier` is true, an additional row appears below the singability description:
- A muted amber label: `"Above/Below section avg (N syl)"`
- A ghost-style **Forge this line** link that pre-fills Variant Forge with only that single
  line and navigates to it.

---

## Integration 3 — RhymeSmith suggestion cards

**Where:** `SuggestionCard` ← `CategoryGrid` ← all 6 `TabsContent` blocks

- `CategoryGrid` receives `targetSyllables?: number` (from `localResult?.targetSyllables`).
- `SuggestionCard` receives `targetSyllables?: number` and renders a compact delta badge
  directly after the `{n}syl` label:
  - `+N` in `text-red-400/50` when the suggestion has more syllables than the target word
  - `−N` in `text-emerald-400/50` when it has fewer
  - Nothing when the syllable count matches exactly

---

## Design Principles

- **Ambient, not prominent.** All new elements use heavily muted colours (`/25`–`/60` opacity)
  so they disappear into the background unless the user is specifically looking for them.
- **No new panels or routes.** Every surface is a small annotation on top of existing UI.
- **Outlier threshold is conservative.** Requiring deviation > `max(sd×1.3, 2)` prevents
  single-word differences from being flagged in sections where every line is already similar.
- **Zero API calls.** All computation is synchronous and client-side.
