/**
 * Versioned prompts for the Stage-4 tag extraction pipeline.
 *
 * Rules:
 *  - TAG_EXTRACTION_PROMPT_VERSION is a monotonically increasing integer.
 *    Bump it whenever the system prompt logic changes; the background worker
 *    will detect songs whose tag_prompt_version < current and re-index them.
 *  - The vocabulary block in the user message is built dynamically from the
 *    `term` table — never hard-coded here.
 */

import { pool } from "@workspace/db";

export const TAG_EXTRACTION_PROMPT_VERSION = 1;

export const TAG_EXTRACTION_SYSTEM = `\
You are a music metadata tagger. Your job is to assign canonical music taxonomy tags to a song based on its style keywords and description.

You will be given:
1. A vocabulary listing all valid canonical tags, grouped by category.
2. The song's keyword styles, style description, and any unresolved keywords the deterministic resolver could not match.

Return a JSON object with a single key "tags" whose value is an array of canonical tag strings.
Example: {"tags": ["hip-hop", "melancholy", "trap"]}

Rules:
- Every tag you return MUST appear verbatim in the vocabulary listing.
- Include at most 5 tags in the array.
- Do not include explanations, markdown, or any text outside the JSON object.
- If no tags apply, return: {"tags": []}`;

interface TermRow {
  canonical: string;
  category: string;
}

/**
 * Build the user-message string for tag extraction.
 * The vocabulary block is fetched live from the `term` table so it always
 * reflects the current seed — never hard-coded.
 */
export async function buildTagExtractionUserMessage(opts: {
  songTitle: string;
  keywordStyles: string;
  styleDescription: string;
  unresolvedKeywords: string[];
}): Promise<string> {
  const res = await pool.query<TermRow>(
    "SELECT canonical, category FROM term ORDER BY category, canonical",
  );

  const grouped = new Map<string, string[]>();
  for (const row of res.rows) {
    const bucket = grouped.get(row.category) ?? [];
    bucket.push(row.canonical);
    grouped.set(row.category, bucket);
  }

  const vocabBlock = [...grouped.entries()]
    .map(([cat, terms]) => `${cat}: ${terms.join(", ")}`)
    .join("\n");

  const unresolvedLine =
    opts.unresolvedKeywords.length > 0
      ? `Unresolved keywords (not in vocabulary): ${opts.unresolvedKeywords.join(", ")}`
      : "All keywords were resolved deterministically.";

  return (
    `=== Vocabulary ===\n${vocabBlock}\n\n` +
    `=== Song ===\n` +
    `Title: ${opts.songTitle || "(untitled)"}\n` +
    `Keyword Styles: ${opts.keywordStyles || "(none)"}\n` +
    `Style Description: ${opts.styleDescription || "(none)"}\n` +
    `${unresolvedLine}\n\n` +
    `Return a JSON object {"tags": [...]} with up to 5 canonical tags from the vocabulary above.`
  );
}
