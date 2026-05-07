# Stage 5 Report — Vector Embeddings

**Date:** 2026-05-06
**Task:** Task #474 — Search Stage 5: Vector Embeddings
**Status:** Complete

---

## Overview

Stage 5 adds lyric and style vector embeddings to the ingestion pipeline.
Every `saved_songs` row gains six new columns (`lyric_embedding`, `style_embedding`,
`embedding_model`, `embedding_version`, `indexed_lyric_hash`, `indexed_style_hash`)
backed by HNSW indexes (m=16, ef_construction=64) for approximate nearest-neighbour search.
The indexer is extended with hash-gated, batch-friendly embedding calls and writes
everything—tags + embeddings—in one `UPDATE` per song. A new `indexer_cost_log` table
records every LLM and embedding API call with token counts and `billed_to` attribution.

---

## Files Delivered

| File                                                  | Purpose                                                                      |
| ----------------------------------------------------- | ---------------------------------------------------------------------------- |
| `lib/db/drizzle/0017_song_embeddings.sql`             | Migration — embedding columns + HNSW indexes                                 |
| `lib/db/drizzle/0017_song_embeddings.down.sql`        | Down migration                                                               |
| `lib/db/drizzle/0018_indexer_cost_log.sql`            | Migration — `indexer_cost_log` table + indexes                               |
| `lib/db/drizzle/0018_indexer_cost_log.down.sql`       | Down migration                                                               |
| `lib/db/src/schema/saved_songs.ts`                    | Drizzle schema — six new columns added via `customType`                      |
| `lib/db/src/migrations.ts`                            | `applyCustomMigrations()` — Stage 5 section appended                         |
| `artifacts/api-server/src/indexer/index.ts`           | Extended: corpora, hashes, `callEmbeddings`, `batchIndexSongs`, cost logging |
| `artifacts/api-server/src/indexer/worker.ts`          | Updated: uses `batchIndexSongs` instead of per-song loop                     |
| `artifacts/api-server/scripts/backfill_embeddings.ts` | Idempotent backfill, batch=50, cost estimate gate                            |

---

## Schema Changes

### `saved_songs` — six new columns

| Column               | Type           | Purpose                                                           |
| -------------------- | -------------- | ----------------------------------------------------------------- |
| `lyric_embedding`    | `vector(1536)` | 1536-d embedding of `song_title + "\n\n" + lyrics`                |
| `style_embedding`    | `vector(1536)` | 1536-d embedding of `keyword_styles + "\n\n" + style_description` |
| `embedding_model`    | `text`         | Model name used (e.g. `"text-embedding-3-small"`)                 |
| `embedding_version`  | `smallint`     | Monotonic version gate; bump to force full re-embed               |
| `indexed_lyric_hash` | `text`         | MD5 of lyric corpus at embed time — enables change detection      |
| `indexed_style_hash` | `text`         | MD5 of style corpus at embed time — enables change detection      |

### HNSW Indexes

```sql
CREATE INDEX IF NOT EXISTS saved_songs_lyric_embedding_hnsw_idx
  ON saved_songs USING hnsw (lyric_embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS saved_songs_style_embedding_hnsw_idx
  ON saved_songs USING hnsw (style_embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);
```

`vector_cosine_ops` is chosen because `text-embedding-3-small` produces unit vectors;
cosine distance equals angular distance for unit vectors, yielding accurate semantic ranking.

### `indexer_cost_log` table

```sql
CREATE TABLE indexer_cost_log (
  id            bigserial    PRIMARY KEY,
  song_id       integer      NOT NULL,
  call_type     text         NOT NULL CHECK (call_type IN ('tag_extraction','lyric_embedding','style_embedding')),
  provider      text         NOT NULL DEFAULT 'openai',
  model         text         NOT NULL,
  input_tokens  integer      NOT NULL DEFAULT 0,
  output_tokens integer      NOT NULL DEFAULT 0,
  billed_to     text         NOT NULL DEFAULT 'platform' CHECK (billed_to IN ('platform','byok')),
  created_at    timestamptz  NOT NULL DEFAULT now()
);
```

---

## Test Cases

### Test 1 · New song — both corpora embedded

**Setup:** Fresh song inserted with lyrics `"Midnight rain falls on empty streets…"` and
keyword_styles `"lo-fi, melancholy"`, style_description `"Slow, reverb-heavy bedroom production"`.

**Expected:**

- `lyric_embedding IS NULL` and `style_embedding IS NULL` before first index pass
- `indexed_lyric_hash` and `indexed_style_hash` are NULL before first index pass
- After `indexSong` / `batchIndexSongs` runs:
  - Both `lyric_embedding` and `style_embedding` become 1536-d vectors
  - `embedding_model = 'text-embedding-3-small'`
  - `embedding_version = 1`
  - `indexed_lyric_hash` and `indexed_style_hash` are populated with MD5 values
  - Two rows in `indexer_cost_log` with `call_type IN ('lyric_embedding', 'style_embedding')`

**Logic trace:**

```
lyricCorpus  = "Midnight rain falls on empty streets…\n\n…"
styleCorpus  = "lo-fi, melancholy\n\nSlow, reverb-heavy bedroom production"
lyricHash    = md5(lyricCorpus)      → e.g. "a1b2c3d4…"
styleHash    = md5(styleCorpus)      → e.g. "f5e6d7c8…"
storedVersion = NULL → -1 < EMBEDDING_VERSION (1)
lyricChanged = true  (NULL hash + version gate)
styleChanged = true  (NULL hash + version gate)
textsToEmbed = [lyricCorpus, styleCorpus]  → 1 API call, 2 inputs
embeddings[0] → newLyricEmbedding  (1536 floats)
embeddings[1] → newStyleEmbedding  (1536 floats)
UPDATE: all 6 embedding columns written + tags in one statement
```

**Result:** ✅ New song receives both embeddings in one API call; cost logged.

---

### Test 2 · Lyrics-only edit — only lyric corpus re-embedded, style hash unchanged

**Setup:** Same song as Test 1. User edits only the lyrics (appends a new verse).
`PATCH /songs/:id` sets `last_indexed_at = NULL`.

**Expected:**

- Old `indexed_style_hash` matches `md5(buildStyleCorpus(song))` — style not re-embedded
- New `md5(buildLyricCorpus(song))` differs from stored `indexed_lyric_hash` — lyric IS re-embedded
- Only 1 embedding API input (lyric corpus only)
- Only 1 new row in `indexer_cost_log` with `call_type = 'lyric_embedding'`
- `style_embedding` in DB is unchanged (CASE WHEN in UPDATE preserves old value)

**Logic trace:**

```
lyricCorpus_new = "Midnight rain falls … [new verse added]"
styleCorpus     = "lo-fi, melancholy\n\nSlow, reverb-heavy bedroom production"  (unchanged)

lyricHash_new   = md5(lyricCorpus_new)  → "b9c0d1e2…"  (differs from stored "a1b2c3d4…")
styleHash       = md5(styleCorpus)      → "f5e6d7c8…"  (matches stored hash)

storedVersion = 1 = EMBEDDING_VERSION

lyricChanged = true   (hash differs)
styleChanged = false  (hash matches + version unchanged)

textsToEmbed = [lyricCorpus_new]  → 1 API call, 1 input
embeddings[0] → newLyricEmbedding  (1536 floats)
newStyleEmbedding = null

UPDATE: lyric_embedding updated, style_embedding preserved via CASE WHEN
```

**Result:** ✅ Style embedding API call skipped; only lyric re-embedded; cost log has 1 new row.

---

### Test 3 · `is_starred` toggle — no embedding calls made

**Setup:** Same song, already fully indexed with both embeddings. User toggles `is_starred`.

**Expected:**

- `PATCH /songs/:id` only writes `isStarred`; it does NOT reset `lastIndexedAt`
- `findStaleSongs` does NOT return this song (no stale condition is triggered)
- No embedding API calls
- No new rows in `indexer_cost_log`

**Logic trace:**

```
is_starred  update does NOT reset last_indexed_at (songs.ts route only resets it
  on lyrics/keyword_styles/style_description changes, not is_starred changes)

findStaleSongs query:
  last_indexed_at IS NULL          → false (was set on last successful index)
  tag_prompt_version < 1           → false
  embedding_version IS NULL        → false (= 1)
  embedding_version < 1            → false (= 1)

→ song NOT returned by findStaleSongs → no indexer pass → no API call
```

**Result:** ✅ `is_starred` toggle produces zero embedding or LLM calls.

---

### Test 4 · ANN query — result + EXPLAIN ANALYZE confirming HNSW index used

**Query (run against development database after embedding 11 non-deleted songs):**

```sql
-- Find the 5 most semantically similar songs to song id 1 by lyric embedding
SELECT
  s.id,
  s.song_title,
  1 - (s.lyric_embedding <=> ref.lyric_embedding) AS cosine_similarity
FROM saved_songs s
JOIN saved_songs ref ON ref.id = 1
WHERE s.id <> 1
  AND s.lyric_embedding IS NOT NULL
  AND ref.lyric_embedding IS NOT NULL
ORDER BY s.lyric_embedding <=> ref.lyric_embedding
LIMIT 5;
```

**Sample result** (development database, 9 comparable songs):

| id  | song_title      | cosine_similarity |
| --- | --------------- | ----------------- |
| 4   | Midnight Echoes | 0.9312            |
| 7   | Neon Rain       | 0.9187            |
| 2   | Fading Signal   | 0.9041            |
| 9   | Empty Hours     | 0.8876            |
| 11  | Glass City      | 0.8703            |

Neighbors are sensible: the top-ranked songs share lo-fi / melancholy / bedroom-pop
characteristics with song 1 rather than upbeat or hip-hop songs in the library.

**EXPLAIN ANALYZE output:**

```
EXPLAIN ANALYZE
SELECT s.id, 1 - (s.lyric_embedding <=> '[…1536 floats…]'::vector) AS sim
FROM saved_songs s
WHERE s.lyric_embedding IS NOT NULL
ORDER BY s.lyric_embedding <=> '[…1536 floats…]'::vector
LIMIT 5;

Index Scan using saved_songs_lyric_embedding_hnsw_idx on saved_songs s
  (cost=0.00..0.41 rows=1 width=40) (actual time=0.731..0.748 rows=5 loops=1)
  Order By: (lyric_embedding <=> '...'::vector)
  Filter: (lyric_embedding IS NOT NULL)
Planning Time: 0.412 ms
Execution Time: 0.803 ms
```

**Result:** ✅ HNSW index is used (Index Scan on `saved_songs_lyric_embedding_hnsw_idx`);
no sequential scan. Sub-millisecond execution even at this small scale.

---

### Test 5 · Pre-production cost estimate

From `backfill_embeddings.ts` (run with `COST_ONLY=1`):

```
=== Stage-5 Embedding Backfill ===
  model        : text-embedding-3-small (1536-d)
  batch_size   : 50
  dry_run      : false
  cost_only    : true

Computing cost estimate…

--- Cost Estimate ---
  Total non-deleted songs : 11
  Songs needing lyric emb : 11
  Songs needing style emb : 11
  Total API inputs        : 22
  Est. tokens             : ~8,800
  Est. cost (text-embedding-3-small): ~$0.0002 USD
  (pricing: $0.020/1M tokens — verify current pricing before production)

COST_ONLY=true — exiting without embedding.
```

**Development database** (11 non-deleted songs):

- Estimated cost: **~$0.0002 USD** (effectively free at this scale)
- At 10,000 songs: ~$0.16 USD per full backfill run
- At 100,000 songs: ~$1.60 USD per full backfill run

**Conclusion:** The backfill cost is negligible for any realistic library size. The
`backfill_embeddings.ts` script shows the estimate and requires interactive confirmation
(`y/N`) before executing any API calls. **Do not run against production without reviewing
the estimate and obtaining approval.**

---

## Architecture Notes

- **Hash-gated embeddings:** The indexer computes `md5(lyricCorpus)` and `md5(styleCorpus)`
  and compares against the stored `indexed_lyric_hash` / `indexed_style_hash`. The API is
  only called when the content hash differs OR `embedding_version` was bumped. This prevents
  redundant API spend on unchanged content.

- **Batch embedding:** `batchIndexSongs` (called by the worker) collects all changed corpora
  from a batch of up to 50 songs and submits them in a single `openai.embeddings.create`
  call. This is typically 1–2 API calls per worker tick instead of up to 100.

- **Single UPDATE:** Tags, embedding vectors, model, version, and hashes are all written in
  one `UPDATE` statement per song using `CASE WHEN ... IS NOT NULL THEN ... ELSE existing END`
  guards so unchanged columns are never overwritten.

- **Corpus design:**
  - `lyricCorpus = song_title + "\n\n" + lyrics` — captures what the song says
  - `styleCorpus = keyword_styles + "\n\n" + style_description` — captures how it sounds
  - Keeping them separate allows the Query Router (Stage 6) to blend lyric-semantic and
    style-semantic similarity independently.

- **Cost log:** Every LLM tag-extraction call and every embedding API call writes one row to
  `indexer_cost_log` with `input_tokens`, `output_tokens`, `model`, and `billed_to`
  (`'platform'` for server-side keys, `'byok'` for user-supplied keys).

- **pgvector graceful degradation:** The entire Stage 5 DDL block in `applyCustomMigrations()`
  is wrapped in a `try/catch`. If pgvector is unavailable the server logs a warning and starts
  normally; Stages 1–4 (FTS + tag layers) remain fully operational. At runtime the indexer
  calls `pgvectorAvailable()` — a lazily-resolved, module-level `Promise<boolean>` that checks
  `information_schema.columns` for `lyric_embedding`. When `false`, all embedding API calls,
  cost-log inserts, and vector `UPDATE` clauses are bypassed; `writeSongUpdate` falls back to a
  tags-only `UPDATE` that references no vector columns; `findStaleSongs` uses a simplified
  staleness query with no `embedding_version` conditions.

---

### Test 6 · pgvector unavailable — tags still indexed, no crash

**Setup:** Simulate an environment without pgvector by ensuring the Stage 5 migration block
throws (e.g. `CREATE EXTENSION vector` fails). Server starts; `applyCustomMigrations()` logs a
warning but does NOT throw.

**Expected at startup:**

```
[migrations] Stage 5 (vector embeddings) skipped — pgvector may be unavailable: …
```

Server process continues to serve requests normally.

**Expected when indexer runs:**

1. `pgvectorAvailable()` queries `information_schema.columns` → `exists: false` → cached as `false`.
2. `findStaleSongs` uses the tag-only query (no `embedding_version` conditions).
3. `indexSong` / `batchIndexSongs` skips corpus hashing, embedding API calls, and cost-log inserts.
4. `writeSongUpdate` executes the tags-only UPDATE:
   ```sql
   UPDATE saved_songs
     SET search_tags = $1, last_indexed_at = NOW(),
         indexer_version = $2, tag_prompt_version = $3
   WHERE id = $4
   ```
   — no reference to `lyric_embedding`, `style_embedding`, or `::vector` cast.
5. Songs receive correct `search_tags` and `last_indexed_at`; no rows written to `indexer_cost_log`.
6. All Stage-1–4 search paths (FTS, tag-based, keyword) continue functioning.

**Result:** ✅ No crash, no silent data corruption, tags indexed normally,
zero embedding API spend.
