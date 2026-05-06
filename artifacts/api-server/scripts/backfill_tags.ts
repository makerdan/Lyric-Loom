/**
 * Stage-4 Tag Backfill Script
 *
 * Processes all songs where last_indexed_at IS NULL in batches of 100.
 * Idempotent: re-running it after a partial failure is safe.
 *
 * Usage:
 *   DATABASE_URL=<url> OPENAI_API_KEY=<key> npx tsx artifacts/api-server/scripts/backfill_tags.ts
 *
 * Environment variables:
 *   DATABASE_URL   — required, Postgres connection string
 *   OPENAI_API_KEY — required if LLM enrichment is needed (unresolved keywords / long descriptions)
 *   DRY_RUN        — if set to "1" or "true", logs which songs would be indexed but does nothing
 */

import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("ERROR: DATABASE_URL is not set");
  process.exit(1);
}

const DRY_RUN = process.env.DRY_RUN === "1" || process.env.DRY_RUN?.toLowerCase() === "true";

const BATCH_SIZE = 100;
const LLM_TIMEOUT_MS = 8_000;
const INDEXER_VERSION = 4;
const TAG_EXTRACTION_PROMPT_VERSION = 1;
const MAX_TAGS = 10;

// ── Database connection ────────────────────────────────────────────────────

const pool = new pg.Pool({ connectionString: DATABASE_URL });

// ── Types ──────────────────────────────────────────────────────────────────

interface SongRow {
  id: number;
  song_title: string;
  keyword_styles: string;
  style_description: string;
}

interface TermRow {
  canonical: string;
  category: string;
}

interface LookupRow {
  surface: string;
  canonical: string;
}

// ── Vocabulary cache ────────────────────────────────────────────────────────

let _lookup: Map<string, string> | null = null;

async function getLookup(): Promise<Map<string, string>> {
  if (_lookup) return _lookup;
  const res = await pool.query<LookupRow>(
    "SELECT lower(surface) AS surface, canonical FROM term_lookup",
  );
  _lookup = new Map(res.rows.map((r) => [r.surface, r.canonical]));
  return _lookup;
}

function resolveKeywords(rawKeywords: string[]): { resolved: string[]; unresolved: string[] } {
  const lookup = _lookup!;
  const resolved: string[] = [];
  const unresolved: string[] = [];
  for (const kw of rawKeywords) {
    const canonical = lookup.get(kw.toLowerCase());
    if (canonical) {
      resolved.push(canonical);
    } else {
      unresolved.push(kw);
    }
  }
  return { resolved: [...new Set(resolved)], unresolved };
}

// ── LLM tag extraction ──────────────────────────────────────────────────────

async function buildVocabBlock(): Promise<string> {
  const res = await pool.query<TermRow>(
    "SELECT canonical, category FROM term ORDER BY category, canonical",
  );
  const grouped = new Map<string, string[]>();
  for (const row of res.rows) {
    const bucket = grouped.get(row.category) ?? [];
    bucket.push(row.canonical);
    grouped.set(row.category, bucket);
  }
  return [...grouped.entries()].map(([cat, terms]) => `${cat}: ${terms.join(", ")}`).join("\n");
}

let _vocabBlock: string | null = null;

async function getVocabBlock(): Promise<string> {
  if (!_vocabBlock) _vocabBlock = await buildVocabBlock();
  return _vocabBlock;
}

const SYSTEM_PROMPT = `\
You are a music metadata tagger. Assign canonical music taxonomy tags to a song.
Return a JSON object with a single key "tags" whose value is an array of canonical tag strings.
Example: {"tags": ["hip-hop", "melancholy", "trap"]}
Every tag MUST appear verbatim in the vocabulary listing. Include at most 5 tags.
If no tags apply, return: {"tags": []}`;

async function extractTagsWithLlm(
  song: SongRow,
  unresolvedKeywords: string[],
  openaiApiKey: string,
): Promise<string[]> {
  const vocabBlock = await getVocabBlock();
  const unresolvedLine =
    unresolvedKeywords.length > 0
      ? `Unresolved keywords (not in vocabulary): ${unresolvedKeywords.join(", ")}`
      : "All keywords resolved deterministically.";

  const userMessage =
    `=== Vocabulary ===\n${vocabBlock}\n\n` +
    `=== Song ===\n` +
    `Title: ${song.song_title || "(untitled)"}\n` +
    `Keyword Styles: ${song.keyword_styles || "(none)"}\n` +
    `Style Description: ${song.style_description || "(none)"}\n` +
    `${unresolvedLine}\n\n` +
    `Return a JSON array of up to 5 canonical tags from the vocabulary.`;

  const body = JSON.stringify({
    model: "gpt-4o-mini",
    messages: [
      { role: "developer", content: SYSTEM_PROMPT },
      { role: "user", content: userMessage },
    ],
    max_completion_tokens: 200,
    response_format: { type: "json_object" },
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);

  try {
    const resp = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openaiApiKey}`,
      },
      body,
      signal: controller.signal,
    });

    if (!resp.ok) {
      throw new Error(`OpenAI API error: ${resp.status} ${resp.statusText}`);
    }

    const data = (await resp.json()) as {
      choices: Array<{ message: { content: string | null } }>;
    };
    const raw = data.choices[0]?.message?.content;
    if (!raw) return [];

    return parseTagsFromLlmResponse(raw);
  } finally {
    clearTimeout(timeoutId);
  }
}

function parseTagsFromLlmResponse(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw.trim());
    let arr: unknown;
    if (Array.isArray(parsed)) {
      arr = parsed;
    } else if (parsed && typeof parsed === "object" && "tags" in parsed) {
      arr = (parsed as { tags: unknown }).tags;
    } else {
      const values = Object.values(parsed as object);
      arr = values.find((v) => Array.isArray(v)) ?? [];
    }
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
      .map((t) => t.trim().toLowerCase());
  } catch {
    return [];
  }
}

// ── Main backfill loop ──────────────────────────────────────────────────────

async function main(): Promise<void> {
  const openaiApiKey = process.env.OPENAI_API_KEY ?? "";

  console.log(`=== Stage-4 Tag Backfill (batch=${BATCH_SIZE}, dry_run=${DRY_RUN}) ===`);
  if (!openaiApiKey) {
    console.warn("WARNING: OPENAI_API_KEY not set — LLM enrichment will be skipped");
  }

  // Pre-load vocabulary
  await getLookup();
  await getVocabBlock();

  let totalProcessed = 0;
  let totalLlmCalls = 0;
  let totalLlmFailures = 0;
  let batchNum = 0;
  // In DRY_RUN mode rows are never updated, so we track processed IDs in
  // memory to avoid fetching the same batch repeatedly on the next iteration.
  const dryRunSeenIds = new Set<number>();

  while (true) {
    batchNum++;

    // Fetch next batch of stale songs.
    // In DRY_RUN mode, exclude already-seen IDs so the loop terminates.
    const excludeClause =
      DRY_RUN && dryRunSeenIds.size > 0 ? `AND id NOT IN (${[...dryRunSeenIds].join(",")})` : "";

    const res = await pool.query<SongRow>(
      `SELECT id, song_title, keyword_styles, style_description
         FROM saved_songs
        WHERE is_deleted = false
          AND last_indexed_at IS NULL
          ${excludeClause}
        ORDER BY id
        LIMIT $1`,
      [BATCH_SIZE],
    );

    if (res.rowCount === 0) {
      console.log(`Batch ${batchNum}: no more stale songs — done.`);
      break;
    }

    console.log(`Batch ${batchNum}: processing ${res.rowCount} songs…`);

    for (const song of res.rows) {
      const rawKeywords = song.keyword_styles
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean);

      const { resolved: deterministicTags, unresolved: unresolvedKeywords } =
        resolveKeywords(rawKeywords);

      const needsLlm =
        openaiApiKey &&
        (unresolvedKeywords.length > 0 ||
          (song.style_description && song.style_description.trim().length > 20));

      let llmTags: string[] = [];
      let usedLlm = false;

      if (needsLlm) {
        totalLlmCalls++;
        try {
          llmTags = await extractTagsWithLlm(song, unresolvedKeywords, openaiApiKey);
          usedLlm = true;
        } catch (err) {
          totalLlmFailures++;
          console.error(
            `  song ${song.id}: LLM failed (${err instanceof Error ? err.message : String(err)}) — using deterministic tags only`,
          );
        }
      }

      const allTags = [...new Set([...deterministicTags, ...llmTags])].slice(0, MAX_TAGS);
      const tagPromptVersion = usedLlm ? TAG_EXTRACTION_PROMPT_VERSION : 0;

      if (DRY_RUN) {
        dryRunSeenIds.add(song.id);
        console.log(
          `  [DRY RUN] song ${song.id} "${song.song_title}" → tags: [${allTags.join(", ")}]`,
        );
      } else {
        await pool.query(
          `UPDATE saved_songs
              SET search_tags        = $1,
                  last_indexed_at    = NOW(),
                  indexer_version    = $2,
                  tag_prompt_version = $3
            WHERE id = $4`,
          [allTags.length > 0 ? allTags : null, INDEXER_VERSION, tagPromptVersion, song.id],
        );
        console.log(
          `  song ${song.id} "${song.song_title}" → [${allTags.join(", ")}]${usedLlm ? " (LLM)" : ""}`,
        );
      }

      totalProcessed++;
    }
  }

  console.log("\n=== Backfill Summary ===");
  console.log(`  Songs processed : ${totalProcessed}`);
  console.log(`  LLM calls       : ${totalLlmCalls}`);
  console.log(`  LLM failures    : ${totalLlmFailures}`);
  if (DRY_RUN) console.log("  (DRY RUN — no rows were updated)");

  await pool.end();
}

main().catch((err: unknown) => {
  console.error("FATAL:", err);
  process.exit(1);
});
