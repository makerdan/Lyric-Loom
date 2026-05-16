/**
 * Stage-6 Query Router — Classifier
 *
 * classify(normalizedQuery, resolvedTags): QueryPlan
 *
 * Token extraction rules applied in order:
 *   1. Filter tokens  — is:starred, is:exported, is:unfinished, is:trash,
 *                       folder:, model:, after:, before:, last:
 *   2. Quoted phrases — double-quoted strings preserved verbatim
 *   3. Residual routing — useFts / useVector / useTag / filterOnly flags set
 *
 * The function is pure and synchronous — no I/O or side-effects.
 * Callers are responsible for resolving vocabulary tags before invoking
 * classify() and passing them via the `resolvedTags` parameter.
 */

export interface QueryFilters {
  isStarred?: true;
  isExported?: true;
  isUnfinished?: true;
  isTrash?: true;
  /** Filter to rows where is_idea = true */
  isIdea?: true;
  /** Filter to rows where is_idea = false (full songs only) */
  isSong?: true;
  /** Raw folder name as typed (case-insensitive match applied in structured layer) */
  folderName?: string;
  /** Model name token, e.g. "gpt-4o" */
  model?: string;
  /** Only songs created on or after this UTC date */
  after?: Date;
  /** Only songs created strictly before this UTC date */
  before?: Date;
  /**
   * Relative recency window, e.g. "7d", "30d", "3m", "1y".
   * Parsed into an absolute date in the structured layer.
   */
  last?: string;
}

export interface QueryPlan {
  /** Hard filter tokens extracted from the query */
  filters: QueryFilters;
  /** Exact-match phrases (from double-quoted segments) */
  quotedPhrases: string[];
  /** Canonical tags resolved from the residual via the vocabulary */
  tags: string[];
  /** Text remaining after removing all filter tokens and quoted phrases */
  residual: string;
  /** No text-search component — structured filtering only */
  filterOnly: boolean;
  /** Run the FTS layer (residual or quoted phrases present) */
  useFts: boolean;
  /** Run the vector layer (meaningful free-text residual present) */
  useVector: boolean;
  /** Run the tag layer (at least one canonical tag resolved) */
  useTag: boolean;
}

/**
 * Strip filter tokens and quoted phrases from a normalized query and return
 * the free-text residual.  Used by callers to resolve vocabulary tags before
 * calling classify(), so tags are extracted from the *residual* (not the raw
 * query which still contains filter tokens like `folder:demos is:starred`).
 *
 *   const residual = computeResidual(normalized);
 *   const tags = await extractTagsFromQuery(residual);
 *   const plan = classify(normalized, tags);
 */
export function computeResidual(normalizedQuery: string): string {
  let r = normalizedQuery;
  r = r.replace(/\bis:starred\b/g, "");
  r = r.replace(/\bis:exported\b/g, "");
  r = r.replace(/\bis:unfinished\b/g, "");
  r = r.replace(/\bis:trash\b/g, "");
  r = r.replace(/\bis:idea\b/g, "");
  r = r.replace(/\bis:song\b/g, "");
  r = r.replace(/\bfolder:"([^"]*)"/g, "");
  r = r.replace(/\bfolder:(\S+)/g, "");
  r = r.replace(/\bmodel:(\S+)/g, "");
  r = r.replace(/\bafter:(\d{4}-\d{2}-\d{2})\b/g, "");
  r = r.replace(/\bbefore:(\d{4}-\d{2}-\d{2})\b/g, "");
  r = r.replace(/\blast:(\d+[dwmy])\b/g, "");
  r = r.replace(/"([^"]*)"/g, "");
  return r.replace(/\s+/g, " ").trim();
}

/**
 * Classify a normalized query into a QueryPlan.
 *
 * Pure synchronous function — performs no I/O.
 *
 * @param normalizedQuery  Output of normalizeQuery(rawQuery)
 * @param resolvedTags     Vocabulary tags pre-resolved by the caller from the
 *                         residual (via computeResidual + extractTagsFromQuery)
 */
export function classify(normalizedQuery: string, resolvedTags: string[] = []): QueryPlan {
  let remaining = normalizedQuery;
  const filters: QueryFilters = {};

  // ── 1. Filter tokens ────────────────────────────────────────────────────────
  // Applied in the documented order; each matched token is consumed from remaining.

  remaining = remaining.replace(/\bis:starred\b/g, () => {
    filters.isStarred = true;
    return "";
  });

  remaining = remaining.replace(/\bis:exported\b/g, () => {
    filters.isExported = true;
    return "";
  });

  remaining = remaining.replace(/\bis:unfinished\b/g, () => {
    filters.isUnfinished = true;
    return "";
  });

  remaining = remaining.replace(/\bis:trash\b/g, () => {
    filters.isTrash = true;
    return "";
  });

  remaining = remaining.replace(/\bis:idea\b/g, () => {
    filters.isIdea = true;
    return "";
  });

  remaining = remaining.replace(/\bis:song\b/g, () => {
    filters.isSong = true;
    return "";
  });

  // folder:"quoted name"  (must come before the bare-word variant)
  remaining = remaining.replace(/\bfolder:"([^"]*)"/g, (_match: string, name: string) => {
    filters.folderName = name.trim();
    return "";
  });

  // folder:word  (bare, single token)
  remaining = remaining.replace(/\bfolder:(\S+)/g, (_match: string, name: string) => {
    if (filters.folderName === undefined) filters.folderName = name;
    return "";
  });

  // model:name
  remaining = remaining.replace(/\bmodel:(\S+)/g, (_match: string, name: string) => {
    filters.model = name;
    return "";
  });

  // after:YYYY-MM-DD
  remaining = remaining.replace(
    /\bafter:(\d{4}-\d{2}-\d{2})\b/g,
    (_match: string, date: string) => {
      filters.after = new Date(date + "T00:00:00Z");
      return "";
    },
  );

  // before:YYYY-MM-DD
  remaining = remaining.replace(
    /\bbefore:(\d{4}-\d{2}-\d{2})\b/g,
    (_match: string, date: string) => {
      filters.before = new Date(date + "T00:00:00Z");
      return "";
    },
  );

  // last:<n><unit>  — e.g. last:7d, last:30d, last:3m, last:1y
  remaining = remaining.replace(/\blast:(\d+[dwmy])\b/g, (_match: string, period: string) => {
    filters.last = period;
    return "";
  });

  // ── 2. Quoted phrases ──────────────────────────────────────────────────────
  const quotedPhrases: string[] = [];

  remaining = remaining.replace(/"([^"]*)"/g, (_match: string, phrase: string) => {
    const trimmed = phrase.trim();
    if (trimmed) quotedPhrases.push(trimmed);
    return "";
  });

  // Collapse extra whitespace left by removals
  remaining = remaining.replace(/\s+/g, " ").trim();

  // ── 3. Residual routing ───────────────────────────────────────────────────
  const hasText = remaining.length > 0;
  const hasQuoted = quotedPhrases.length > 0;
  const hasTags = resolvedTags.length > 0;

  const useFts = hasText || hasQuoted;
  // Semantic vector search is useful when there is free-text beyond a quoted phrase
  const useVector = hasText && remaining.length >= 2;
  const useTag = hasTags;
  const filterOnly = !useFts && !useVector && !useTag;

  return {
    filters,
    quotedPhrases,
    tags: resolvedTags,
    residual: remaining,
    filterOnly,
    useFts,
    useVector,
    useTag,
  };
}
