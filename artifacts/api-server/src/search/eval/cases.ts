/**
 * Search-ranking evaluation — labeled test cases
 *
 * Each case supplies synthetic layer outputs (exactly what FTS / vector / tag
 * / structured would return for the described scenario) and declares which
 * song ID should appear at rank 1 in the merged result.
 *
 * FTS scores are expressed as already-normalised values in [0, 1) — i.e.
 * raw_fts / (raw_fts + 1), same as the real FTS layer produces.
 * Vector scores are cosine similarities in [0, 1].
 * Tag scores are overlap ratios in (0, 1].
 *
 * The test cases exercise every weight constant in merge.ts:
 *   WEIGHTS_WITH_VECTOR / WEIGHTS_WITHOUT_VECTOR — cases 1–5, 9, 11
 *   STAR_BONUS                                   — cases 5, 6
 *   RECENCY_DECAY_RATE                           — case 10
 *   OPEN_RECENCY_BOOST_CAP / half-life           — cases 7, 8
 *   Score threshold (0.05 drop)                  — case 12
 *   is:idea filter (filterOnly gate)             — case 13
 */

import type { StructuredRow } from "../layers/structured";
import type { FtsRow } from "../layers/fts";
import type { TagRow } from "../layers/tag";
import type { VectorRow } from "../layers/vector";
import type { QueryPlan } from "../classify";

export interface EvalCase {
  id: number;
  description: string;
  scenario: string;
  plan: QueryPlan;
  structured: StructuredRow[];
  fts: FtsRow[];
  tag: TagRow[];
  vector: VectorRow[];
  expectedTopId: number;
  rationale: string;
}

// ── Plan helpers ──────────────────────────────────────────────────────────────

function ftsPlan(residual = "query"): QueryPlan {
  return {
    filters: {},
    quotedPhrases: [],
    tags: [],
    residual,
    filterOnly: false,
    useFts: true,
    useVector: false,
    useTag: false,
  };
}

function vectorPlan(residual = "query"): QueryPlan {
  return {
    filters: {},
    quotedPhrases: [],
    tags: [],
    residual,
    filterOnly: false,
    useFts: true,
    useVector: true,
    useTag: false,
  };
}

function tagPlan(): QueryPlan {
  return {
    filters: {},
    quotedPhrases: [],
    tags: ["pop", "upbeat"],
    residual: "",
    filterOnly: false,
    useFts: false,
    useVector: false,
    useTag: true,
  };
}

function filterOnlyPlan(filters: QueryPlan["filters"] = {}): QueryPlan {
  return {
    filters,
    quotedPhrases: [],
    tags: [],
    residual: "",
    filterOnly: true,
    useFts: false,
    useVector: false,
    useTag: false,
  };
}

// ── StructuredRow helpers ─────────────────────────────────────────────────────

function row(
  songId: number,
  isStarred = false,
  lastOpenedAt: Date | null = null,
  ageInDays = 0,
): StructuredRow {
  return {
    songId,
    isStarred,
    lastOpenedAt,
    createdAt: new Date(Date.now() - ageInDays * 86_400_000),
  };
}

// ── Cases ─────────────────────────────────────────────────────────────────────

export const EVAL_CASES: EvalCase[] = [
  // ── Case 1: Exact title match ─────────────────────────────────────────────
  {
    id: 1,
    description: "Exact title match",
    scenario:
      "User searches 'Neon Rain'. Song 10 has 'Neon Rain' as title (high FTS). " +
      "Song 20 is an unrelated song with low FTS. FTS-only plan (short query).",
    plan: ftsPlan("neon rain"),
    structured: [row(10), row(20)],
    fts: [
      { songId: 10, ftsScore: 0.47 }, // ts_rank_cd exact-title ≈ 1.0 → normalised ≈ 0.47 (raw=0.9)
      { songId: 20, ftsScore: 0.09 }, // weak match
    ],
    tag: [],
    vector: [],
    expectedTopId: 10,
    rationale:
      "Song 10 FTS score is 5× higher; with WEIGHTS_WITHOUT_VECTOR.fts it dominates clearly.",
  },

  // ── Case 2: Partial title match ranks above unrelated song ────────────────
  {
    id: 2,
    description: "Partial title match",
    scenario:
      "User searches 'rain'. Song 10 has 'Neon Rain' (moderate FTS). " +
      "Song 20 has an unrelated title (very low FTS).",
    plan: ftsPlan("rain"),
    structured: [row(10), row(20)],
    fts: [
      { songId: 10, ftsScore: 0.33 }, // partial match, normalised from raw≈0.5
      { songId: 20, ftsScore: 0.07 }, // barely matches
    ],
    tag: [],
    vector: [],
    expectedTopId: 10,
    rationale:
      "Song 10 scores 0.65×0.33 ≈ 0.21 vs 0.65×0.07 ≈ 0.05, so Song 10 edges above threshold and ranks first.",
  },

  // ── Case 3: Lyric snippet match with vector layer active ──────────────────
  {
    id: 3,
    description: "Lyric snippet match (FTS + vector)",
    scenario:
      "User searches 'dancing in the dark streets tonight'. " +
      "Song 10 contains that lyric phrase (high FTS, high vector). " +
      "Song 20 has stylistic similarity only (zero FTS, moderate vector).",
    plan: vectorPlan("dancing in the dark streets tonight"),
    structured: [row(10), row(20)],
    fts: [
      { songId: 10, ftsScore: 0.45 }, // lyric phrase match
    ],
    tag: [],
    vector: [
      { songId: 10, vectorScore: 0.82 }, // strong semantic match
      { songId: 20, vectorScore: 0.71 }, // stylistically similar but different content
    ],
    expectedTopId: 10,
    rationale:
      "Song 10 combined = 0.40×0.45 + 0.50×0.82 = 0.18+0.41 = 0.59. " +
      "Song 20 = 0.50×0.71 = 0.355. Song 10 wins on FTS+vector combo.",
  },

  // ── Case 4: Style keyword via tag layer ───────────────────────────────────
  {
    id: 4,
    description: "Style keyword match via tag layer",
    scenario:
      "User searches with style tags 'pop upbeat'. " +
      "Song 10 has both tags (tagScore=1.0). Song 20 has one tag (tagScore=0.5).",
    plan: tagPlan(),
    structured: [row(10), row(20)],
    fts: [],
    tag: [
      { songId: 10, tagScore: 1.0 },
      { songId: 20, tagScore: 0.5 },
    ],
    vector: [],
    expectedTopId: 10,
    rationale:
      "Song 10 rawScore = 0.30×1.0 = 0.30; Song 20 = 0.30×0.5 = 0.15. Song 10 ranks first.",
  },

  // ── Case 5: Starred song floats above equal-scoring unstarred song ────────
  {
    id: 5,
    description: "Starred song bonus",
    scenario: "Both songs match equally on FTS. Song 20 is starred. No vector, no tags.",
    plan: ftsPlan("neon"),
    structured: [row(10, false), row(20, true)],
    fts: [
      { songId: 10, ftsScore: 0.45 },
      { songId: 20, ftsScore: 0.45 },
    ],
    tag: [],
    vector: [],
    expectedTopId: 20,
    rationale: "Both songs score 0.65×0.45 = 0.29; starred Song 20 adds STAR_BONUS so it leads.",
  },

  // ── Case 6: is:starred filter (filterOnly) — starred songs surface first ──
  {
    id: 6,
    description: "is:starred filter (filterOnly mode)",
    scenario:
      "User searches 'is:starred'. Pure filter pass — no text layers. " +
      "Song 10 is starred, Song 20 is not starred (both pass structured layer here " +
      "but in reality only starred songs pass; simulate with is:starred on structured).",
    plan: filterOnlyPlan({ isStarred: true }),
    structured: [row(10, true), row(20, false)],
    fts: [],
    tag: [],
    vector: [],
    expectedTopId: 10,
    rationale:
      "Song 10 is starred → finalScore = STAR_BONUS. Song 20 is not starred → score 0. " +
      "Song 10 ranks first by STAR_BONUS alone.",
  },

  // ── Case 7: Last-opened boost surfaces recently-worked-on song ────────────
  {
    id: 7,
    description: "Last-opened recency boost",
    scenario:
      "Two songs with identical FTS scores. Song 20 was opened today. Song 10 was never opened.",
    plan: ftsPlan("chorus"),
    structured: [row(10, false, null), row(20, false, new Date())],
    fts: [
      { songId: 10, ftsScore: 0.45 },
      { songId: 20, ftsScore: 0.45 },
    ],
    tag: [],
    vector: [],
    expectedTopId: 20,
    rationale:
      "Song 20 gets full OPEN_RECENCY_BOOST_CAP (0.07) on top of equal FTS, so it ranks first.",
  },

  // ── Case 8: Half-life decay on last-opened boost ──────────────────────────
  {
    id: 8,
    description: "Last-opened boost decays at 30-day half-life",
    scenario:
      "Song 10 was opened 30 days ago (half-life → 50% boost). " +
      "Song 20 was opened today (full boost). Equal FTS scores.",
    plan: ftsPlan("melody"),
    structured: [
      row(10, false, new Date(Date.now() - 30 * 86_400_000)),
      row(20, false, new Date()),
    ],
    fts: [
      { songId: 10, ftsScore: 0.45 },
      { songId: 20, ftsScore: 0.45 },
    ],
    tag: [],
    vector: [],
    expectedTopId: 20,
    rationale: "Song 20 gets full cap (0.07); Song 10 gets cap×0.5 (0.035). Song 20 ranks first.",
  },

  // ── Case 9: FTS only (no vector) on lyric content ────────────────────────
  {
    id: 9,
    description: "FTS-only lyric content match",
    scenario:
      "Short query that triggers FTS but not vector (useVector=false). " +
      "Song 10 contains the unique lyric word. Song 20 does not appear in FTS.",
    plan: ftsPlan("midnight"),
    structured: [row(10), row(20)],
    fts: [{ songId: 10, ftsScore: 0.38 }],
    tag: [],
    vector: [],
    expectedTopId: 10,
    rationale:
      "Song 20 has no text-layer hit so it is excluded (non-filterOnly). Song 10 is the only result.",
  },

  // ── Case 10: Recency decay penalises old songs ────────────────────────────
  {
    id: 10,
    description: "Recency decay on old songs",
    scenario:
      "Both songs have identical FTS scores. Song 10 is brand new. " +
      "Song 20 is exactly 365 days old.",
    plan: ftsPlan("love"),
    structured: [row(10, false, null, 0), row(20, false, null, 365)],
    fts: [
      { songId: 10, ftsScore: 0.45 },
      { songId: 20, ftsScore: 0.45 },
    ],
    tag: [],
    vector: [],
    expectedTopId: 10,
    rationale:
      "Song 20 is penalised by RECENCY_DECAY_RATE (≈8% reduction at 1 year). " +
      "Song 10 retains full score and ranks first.",
  },

  // ── Case 11: FTS + vector combined beats vector-only ─────────────────────
  {
    id: 11,
    description: "FTS + vector combined outscores vector-only",
    scenario:
      "Song 10 has a strong FTS match AND a good vector score. " +
      "Song 20 has only a slightly better vector score but no FTS match.",
    plan: vectorPlan("dark reflections"),
    structured: [row(10), row(20)],
    fts: [{ songId: 10, ftsScore: 0.42 }],
    tag: [],
    vector: [
      { songId: 10, vectorScore: 0.76 },
      { songId: 20, vectorScore: 0.8 },
    ],
    expectedTopId: 10,
    rationale:
      "Song 10 = 0.40×0.42 + 0.50×0.76 = 0.168+0.380 = 0.548. " +
      "Song 20 = 0.50×0.80 = 0.400. Song 10 wins because FTS adds decisive signal.",
  },

  // ── Case 12: Score threshold drops weak FTS matches ──────────────────────
  {
    id: 12,
    description: "Score threshold eliminates weak FTS matches",
    scenario:
      "Song 10 has a very weak FTS score (0.07) that after applying WEIGHTS_WITHOUT_VECTOR.fts " +
      "yields finalScore < 0.05. Song 20 is absent from FTS entirely.",
    plan: ftsPlan("obscure"),
    structured: [row(10), row(20)],
    fts: [{ songId: 10, ftsScore: 0.07 }],
    tag: [],
    vector: [],
    expectedTopId: -1,
    rationale:
      "finalScore = 0.65×0.07 = 0.0455 < SCORE_THRESHOLD (0.05). " +
      "Both songs are dropped; result list is empty (expectedTopId=-1 means empty results).",
  },

  // ── Case 13: is:idea filter — only idea songs surface; ranked by star bonus ─
  {
    id: 13,
    description: "is:idea filter (filterOnly) — idea songs ranked by star signal",
    scenario:
      "User searches 'is:idea'. The structured layer has already hard-filtered to idea-type " +
      "songs only (is_idea=true). merge() receives them in filterOnly mode and ranks purely " +
      "by star bonus / recency. Song 30 is starred, Song 40 is not.",
    plan: filterOnlyPlan({ isIdea: true }),
    structured: [row(30, true), row(40, false)],
    fts: [],
    tag: [],
    vector: [],
    expectedTopId: 30,
    rationale:
      "Both songs are brand-new idea notes with no text-layer scores. " +
      "Song 30 earns STAR_BONUS (0.12) so finalScore=0.12 > 0 for Song 40. " +
      "Song 30 ranks first, confirming is:idea queries correctly thread through " +
      "filterOnly merge and star-boost logic.",
  },
];
