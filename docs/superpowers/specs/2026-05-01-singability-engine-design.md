# Singability Engine — Design Spec

**Date:** 2026-05-01  
**Status:** Approved, pending implementation  
**Scope:** RhymeSmith page — new right-panel report + floating score badge + line-highlight interaction

---

## Overview

The Singability Engine runs nine checks against the parsed lyrics and distills the results into a **Singability Index (0–100)**. It lives entirely on the client — no network calls, no new API routes. The report replaces the current empty state in the RhymeSmith right panel; selecting a word switches the panel back to rhyme results as normal.

---

## Files

| File                                                             | Action                                              |
| ---------------------------------------------------------------- | --------------------------------------------------- |
| `artifacts/lyric-assistant/src/lib/singability-engine.ts`        | **Create** — pure analysis library                  |
| `artifacts/lyric-assistant/src/components/singability-panel.tsx` | **Create** — report UI component                    |
| `artifacts/lyric-assistant/src/pages/rhymesmith.tsx`             | **Modify** — wire up memos, badge, empty-state swap |

---

## 1. Core Library (`singability-engine.ts`)

### Types

```ts
export type IssueType =
  | "cluster"
  | "long"
  | "short"
  | "rhythm"
  | "rhyme"
  | "breath"
  | "plosive"
  | "symmetry"
  | "sibilance";

export type Severity = "high" | "medium" | "low";

export interface SingabilityIssue {
  type: IssueType;
  severity: Severity;
  section: string; // human-readable section label, e.g. "Verse 1"
  lineId: string | null; // null for section-level issues
  lineCharOffset: number | null; // character offset of line start in raw lyrics string
  lineLength: number | null; // length of the line text (for setSelectionRange)
  detail: string; // plain-English description shown in the panel
}

export interface SingabilityReport {
  score: number; // 0–100
  label: "Excellent" | "Good" | "Fair" | "Needs Work";
  issues: SingabilityIssue[];
}
// Colour is derived from score in the component, not stored in data.
```

### `analyzeSingability(parsed: ParsedLyrics, rawLyrics: string): SingabilityReport`

Takes the already-parsed lyrics structure and the raw lyrics string (needed to compute `lineCharOffset` values). Returns a `SingabilityReport`.

#### Check descriptions

All line-level checks receive a per-line syllable count via `lineSyllables()` (re-exported from `flow-analyzer.ts`).

| #   | Type        | Severity | Trigger condition                                                                                                                                                                                                                           |
| --- | ----------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | -------- | --------- | ------------- | --- | ------------------------------------------------------------------------------------------ |
| 1   | `cluster`   | high     | Line contains a run of 4+ consecutive consonants (regex `[bcdfghjklmnpqrstvwxyz]{4,}/gi`)                                                                                                                                                   |
| 2   | `rhythm`    | medium   | Section std-dev of syllable counts > 3.5 AND section has > 2 lines                                                                                                                                                                          |
| 3   | `rhyme`     | medium   | 4 or more consecutive lines within a section share no end-rhyme. End-rhyme key = last word lowercased, last 2+ chars (vowel onset to end); uses the same suffix-extraction logic as `rhyme-engine.ts`. Two lines rhyme if their keys match. |
| 4   | `long`      | medium   | Line syllable count > 14                                                                                                                                                                                                                    |
| 5   | `breath`    | medium   | Line word count > 9 and line contains no comma, period, semicolon, dash, or ellipsis                                                                                                                                                        |
| 6   | `plosive`   | low      | Line contains 3+ hard-stop consonants (p, b, t, d, k, g) in a sequence of 4 consecutive words                                                                                                                                               |
| 7   | `symmetry`  | low      | Two sections with the same type (e.g. both "verse") differ in line count by more than 2                                                                                                                                                     |
| 8   | `sibilance` | low      | Line contains 3+ sibilant words. A word is sibilant if it matches `/\b(s[aeiou]                                                                                                                                                             | sh  | z[aeiou] | ch[aeiou] | [aeiou]s(?!t) | ce  | ci)/i` — covers leading s/sh/z/ch and soft-c sounds. Count ≥ 3 per line triggers the flag. |
| 9   | `short`     | low      | Line syllable count < 3 AND section has > 2 lines (avoids flagging intentional single-word punches)                                                                                                                                         |

#### Scoring

Each check type owns a slice of the 100-point budget. Deductions scale with prevalence (how many lines or sections are affected), using a square-root curve so a single bad line doesn't tank the score but widespread issues do.

| Check     | Max deduction |
| --------- | ------------- |
| cluster   | 18            |
| rhythm    | 14            |
| rhyme     | 14            |
| long      | 12            |
| breath    | 12            |
| plosive   | 8             |
| symmetry  | 8             |
| sibilance | 8             |
| short     | 6             |
| **Total** | **100**       |

**Line-level checks** (cluster, long, short, breath, plosive, sibilance):  
`deduction = weight × clamp(affectedLines / totalLines, 0, 1)^0.5`

**Section-level checks** (rhythm, rhyme, symmetry):  
`deduction = weight × failingSections / totalSections`

Final score: `max(0, round(100 - sum(deductions)))`

Score bands:

| Range  | Label      | Tailwind colour    |
| ------ | ---------- | ------------------ |
| 85–100 | Excellent  | `text-emerald-400` |
| 70–84  | Good       | `text-amber-400`   |
| 50–69  | Fair       | `text-orange-400`  |
| 0–49   | Needs Work | `text-rose-400`    |

---

## 2. Singability Panel (`singability-panel.tsx`)

### Props

```ts
interface SingabilityPanelProps {
  report: SingabilityReport | null;
  onIssueClick: (issue: SingabilityIssue) => void;
}
```

### Layout

```
┌─────────────────────────────────────────┐
│  [score number]   [label]               │
│  ████████████░░░░ progress bar          │
│  "N issues found" or "Great profile ✓"  │
├─────────────────────────────────────────┤
│  ● Verse 1 · Line 2                     │
│    Hard cluster "ngths" — smooth this   │
│                                         │
│  ● Chorus                               │
│    Uneven rhythm (std dev 4.2)          │
│    …                                    │
└─────────────────────────────────────────┘
```

- Score number: large (`text-4xl font-black`), colour derived from `report.score` using the band table above
- Progress bar: colour-coded fill matching score band
- Issue rows: severity dot (red/amber/grey) · bold section label · detail text
- Clicking an issue row calls `onIssueClick(issue)`
- No-issues state: green checkmark + "Great singability profile — ready to sing"
- Loading/null state: skeleton placeholder (shown while lyrics are empty)

---

## 3. RhymeSmith page changes (`rhymesmith.tsx`)

### New state

```ts
const [lineHighlight, setLineHighlight] = useState<{
  charOffset: number;
  lineLength: number;
  startedAt: number; // Date.now() — drives fade-out timing
} | null>(null);
```

### New memos

```ts
// parseLyrics imported from "@/lib/lyric-parser" — same parser used by Lyric Lens
const parsed = useMemo(() => (lyrics.trim() ? parseLyrics(lyrics) : null), [lyrics]);

const singabilityReport = useMemo(
  () => (parsed ? analyzeSingability(parsed, lyrics) : null),
  [parsed, lyrics],
);
```

### Empty-state swap

```tsx
{selection === null ? (
  <SingabilityPanel
    report={singabilityReport}
    onIssueClick={handleIssueClick}
  />
) : (
  /* existing 6-tab rhyme results … */
)}
```

### Floating score badge

Rendered inside the lyrics panel wrapper (relative-positioned), pinned bottom-right:

```tsx
{
  singabilityReport && (
    <button
      className="absolute bottom-3 right-3 …score-band colours…"
      onClick={() => setSelection(null)}
      title="View Singability report"
    >
      {singabilityReport.score} / 100
    </button>
  );
}
```

Clicking the badge when rhyme results are showing clears `selection`, revealing the report.

### `handleIssueClick`

```ts
function handleIssueClick(issue: SingabilityIssue) {
  if (issue.lineCharOffset === null || issue.lineLength === null) return;

  const ta = textareaRef.current;
  if (!ta) return;

  // 1. Select & scroll to the line
  ta.focus();
  ta.setSelectionRange(issue.lineCharOffset, issue.lineCharOffset + issue.lineLength);

  // 2. Set highlight state; a useEffect renders the overlay and starts the timer
  setLineHighlight({
    charOffset: issue.lineCharOffset,
    lineLength: issue.lineLength,
    startedAt: Date.now(),
  });

  // 3. Auto-clear after 1500ms
  setTimeout(() => setLineHighlight(null), 1500);
}
```

### Highlight overlay

A `<div>` absolutely positioned over the lyrics textarea, rendered when `lineHighlight !== null`.

Position computation (in a `useEffect` or inline style calculation):

- Count `\n` chars before `lineHighlight.charOffset` → `lineIndex`
- `lineHeight` from `getComputedStyle(ta).lineHeight`
- `top = ta.offsetTop + paddingTop + lineIndex * lineHeight - ta.scrollTop`
- `height = lineHeight`
- Width matches textarea inner width

Opacity transitions: 1.0 from t=0 → t=1000ms, then fades to 0 by t=1500ms (CSS transition or `requestAnimationFrame`). Colour: amber (`bg-amber-400/25 border-l-2 border-amber-400`). `pointer-events: none` so it doesn't block typing.

---

## Constraints

- All 9 checks are synchronous and client-side — no API calls, no loading states on the report itself
- `analyzeSingability` is a pure function — safe to memoize, easy to unit-test
- The overlay uses `pointer-events: none` — it never blocks editing
- `parseLyrics` is already in the codebase; RhymeSmith simply adds a memo for it
- No new routes, no schema changes, no API spec changes

---

## Out of Scope

- AI-powered suggestions for fixing flagged lines (possible future feature)
- Per-word sibilance/plosive highlighting within a line (just line-level for now)
- Exporting the report
