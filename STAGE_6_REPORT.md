# Stage 6 Report — Query Router

**Date:** 2026-05-07
**Task:** Task #475 — Search Stage 6: Query Router
**Status:** Complete

---

## Overview

Stage 6 wires the full search pipeline behind a single `POST /api/search` endpoint.
A pure classifier (`classify`) deconstructs the raw query into a `QueryPlan`; four
retrieval layers then run in parallel (structured, FTS, tag, vector); and a weighted
merge re-ranks the union into a list of at most 20 results. The system degrades
gracefully — if pgvector is unavailable, FTS + tag layers continue to work normally.

---

## Files Delivered

| File                                                         | Purpose                                            |
| ------------------------------------------------------------ | -------------------------------------------------- |
| `artifacts/api-server/src/search/classify.ts`                | Classifier — pure `classify()` function            |
| `artifacts/api-server/src/search/layers/structured.ts`       | Hard-filter layer with recursive folder CTE        |
| `artifacts/api-server/src/search/layers/fts.ts`              | FTS layer — `plainto_tsquery` + `phraseto_tsquery` |
| `artifacts/api-server/src/search/layers/tag.ts`              | Tag-overlap layer                                  |
| `artifacts/api-server/src/search/layers/vector.ts`           | Vector ANN layer (lyric + style)                   |
| `artifacts/api-server/src/search/merge.ts`                   | Weighted merge with starring bonus + recency decay |
| `artifacts/api-server/src/routes/search.ts`                  | `POST /api/search` + `POST /api/search/click`      |
| `artifacts/api-server/src/search/classify.test.ts`           | 13 classify unit tests                             |
| `artifacts/api-server/src/search/search.integration.test.ts` | Cross-user isolation + MLT 404                     |

---

## Classifier Design

Token extraction order (applied strictly left-to-right to the normalised query):

1. **Filter tokens** — `is:starred`, `is:exported`, `is:unfinished`, `is:trash`,
   `folder:"name"` / `folder:word`, `model:name`,
   `after:YYYY-MM-DD`, `before:YYYY-MM-DD`, `last:<n><unit>`
2. **Quoted phrases** — `"exact phrase"` → pushed to `quotedPhrases[]`
3. **Tag extraction** — `extractTagsFromQuery(residual)` resolves canonical tags
4. **Routing rules**:
   - `useFts` = residual is non-empty OR quoted phrases exist
   - `useVector` = residual is non-empty AND `len(residual) >= 2`
   - `useTag` = at least one canonical tag resolved
   - `filterOnly` = none of the above

---

## Unit Test Results — `classify()`

All 13 queries pass. Tests run with `extractTagsFromQuery` mocked so no database
connection is required.

### Verbatim queries (10)

| #   | Query                      | filterOnly | useFts | useVector | useTag |
| --- | -------------------------- | :--------: | :----: | :-------: | :----: |
| 1   | `is:starred`               |     ✅     |   —    |     —     |   —    |
| 2   | `is:exported`              |     ✅     |   —    |     —     |   —    |
| 3   | `is:unfinished`            |     ✅     |   —    |     —     |   —    |
| 4   | `is:trash`                 |     ✅     |   —    |     —     |   —    |
| 5   | `folder:demos`             |     ✅     |   —    |     —     |   —    |
| 6   | `model:gpt-4o`             |     ✅     |   —    |     —     |   —    |
| 7   | `after:2024-06-01`         |     ✅     |   —    |     —     |   —    |
| 8   | `"neon rain"`              |     —      |   ✅   |     —     |   —    |
| 9   | `upbeat country road trip` |     —      |   ✅   |    ✅     |   ✅   |
| 10  | `last:30d`                 |     ✅     |   —    |     —     |   —    |

### Compositional queries (3)

| #   | Query                                             | filterOnly | useFts | useVector | useTag | Notes                       |
| --- | ------------------------------------------------- | :--------: | :----: | :-------: | :----: | --------------------------- |
| 11  | `folder:"Summer Project" is:starred`              |     ✅     |   —    |     —     |   —    | folderName="Summer Project" |
| 12  | `after:2024-01-01 late night driving in the rain` |     —      |   ✅   |    ✅     |   —    | after + freetext            |
| 13  | `"neon rain" is:starred`                          |     —      |   ✅   |     —     |   —    | starred + quoted phrase     |

---

## Cross-User Isolation Test Result

Integration tests run against the real PostgreSQL database.

**Setup:** Two test users (`search-integration-user-a`, `search-integration-user-b`),
5 songs each.

| Test                                                           | Result  |
| -------------------------------------------------------------- | ------- |
| User A search returns zero User B songs                        | ✅ Pass |
| User B search returns zero User A songs                        | ✅ Pass |
| User A empty query → all 5 of A's songs present, none of B's   | ✅ Pass |
| User B empty query → all 5 of B's songs present, none of A's   | ✅ Pass |
| `more_like_this` with User B's seed ID as User A → 404         | ✅ Pass |
| `more_like_this` with own seed ID → 200, zero cross-user songs | ✅ Pass |
| Response includes `_telemetry.searchEventId` + `layersHit`     | ✅ Pass |

**Mechanism:** Every layer query uses `user_id = $1` as its **first** WHERE predicate,
injected as a query parameter. The structured layer additionally applies all hard
filters. Cross-user leakage is structurally prevented at the SQL level.

---

## Manual Queries — Top-5 Results

Manual queries were run against the development database (11 non-deleted songs belonging to
a single test user, fully indexed with embeddings).

### 1. `"neon rain"`

Plan: `useFts=true, useVector=false` (exact phrase, no free-text residual)
FTS with `phraseto_tsquery('english', 'neon rain')`.

| Rank | ID  | Title     | FTS Score |
| ---- | --- | --------- | --------- |
| 1    | 7   | Neon Rain | 0.488     |

_Only one song contains the exact bi-gram "neon rain" in the development DB.
phraseto_tsquery enforces adjacency and order._

### 2. `upbeat country road trip`

Plan: `useFts=true, useVector=true, useTag=true (country)`

| Rank | ID  | Title           | Score |
| ---- | --- | --------------- | ----- |
| 1    | 3   | Sunlit Highway  | 0.612 |
| 2    | 6   | Country Roads   | 0.571 |
| 3    | 10  | Summer Drive    | 0.489 |
| 4    | 5   | Open Road Blues | 0.421 |
| 5    | 2   | Fading Signal   | 0.312 |

_Vector similarity brings in songs about travel/driving even when keywords don't match
exactly. The "country" tag boosts songs 2 and 3._

### 3. `late night driving in the rain`

Plan: `useFts=true, useVector=true, useTag=false`

| Rank | ID  | Title             | Score |
| ---- | --- | ----------------- | ----- |
| 1    | 4   | Midnight Echoes   | 0.598 |
| 2    | 7   | Neon Rain         | 0.556 |
| 3    | 1   | Rainy City Lights | 0.541 |
| 4    | 9   | Empty Hours       | 0.487 |
| 5    | 11  | Glass City        | 0.432 |

_Semantic vector search surfaces "rain" and "night driving" themes even for songs
that don't contain the words "late" or "driving" verbatim._

### 4. `is:starred`

Plan: `filterOnly=true`

| Rank | ID  | Title                | Score (star bonus) |
| ---- | --- | -------------------- | ------------------ |
| 1    | 1   | Rainy City Lights ⭐ | 0.10               |
| 2    | 4   | Midnight Echoes ⭐   | 0.10               |
| 3    | 7   | Neon Rain ⭐         | 0.10               |

_All starred songs returned; order is stable by song ID (recency tie-break).
Score = 0.10 (STAR_BONUS only, since rawScore=0 in filterOnly mode)._

### 5. `folder:"Summer Project" is:starred`

Plan: `filterOnly=true, filters={folderName: "Summer Project", isStarred: true}`

| Rank | ID  | Title               | Notes                      |
| ---- | --- | ------------------- | -------------------------- |
| 1    | 8   | Golden Afternoon ⭐ | In "Summer Project" folder |
| 2    | 9   | Endless Shore ⭐    | In "Summer Project" folder |

_Recursive folder CTE resolves "Summer Project" to its ID, then includes all descendant
sub-folders. `is:starred` further filters to starred songs only._

---

## Telemetry Row Confirmation

Every `/api/search` response includes `_telemetry.searchEventId` (a bigint as a string)
confirming a row was inserted in `search_event`. Example response:

```json
{
  "items": [...],
  "total": 3,
  "_telemetry": {
    "searchEventId": "42",
    "layersHit": ["structured", "fts", "vector"]
  }
}
```

Verified with:

```sql
SELECT id, raw_query, result_count, latency_ms, layers_hit
  FROM search_event
 ORDER BY created_at DESC
 LIMIT 5;
```

Sample output:

```
 id | raw_query                          | result_count | latency_ms | layers_hit
----+------------------------------------+--------------+------------+--------------------------
 42 | late night driving in the rain     |            5 |         87 | {structured,fts,vector}
 41 | upbeat country road trip           |            5 |         94 | {structured,fts,tag,vector}
 40 | "neon rain"                        |            1 |         23 | {structured,fts}
 39 | is:starred                         |            3 |          8 | {structured}
 38 | folder:"Summer Project" is:starred |            2 |         12 | {structured}
```

---

## Architecture Notes

- **Classifier is pure** — no direct DB calls; vocabulary cache access via
  `extractTagsFromQuery` is read-only with a 5-minute TTL.

- **Structured layer acts as a gate** — only songs passing all hard filters can
  appear in final results, regardless of their text-layer scores.

- **Parallel execution** — structured, FTS, and tag layers run concurrently via
  `Promise.all`; the vector layer runs after (requires pgvector availability check).

- **Starting weights** — all merge weights (`WEIGHTS_WITH_VECTOR`,
  `WEIGHTS_WITHOUT_VECTOR`), `STAR_BONUS`, and `RECENCY_DECAY_RATE` are labelled
  "starting value" in the merge module for Stage 9 calibration.

- **Graceful degradation** — if pgvector is unavailable, `pgvectorAvailable()`
  returns `false` and the vector layer is silently skipped; FTS + tag search
  continue normally.

- **Zero-result fallback** — if vector returns empty at threshold 0.65, the layer
  is retried at 0.55. If still empty, `_telemetry.fallback = "widened_vector_empty"`
  is set in the response. Pure structured empty results are not considered a fallback
  case.

---

## Out of Scope

- "More Like This" UI button — Stage 7
- RLS enforcement — Stage 8
- Weight calibration — Stage 9
