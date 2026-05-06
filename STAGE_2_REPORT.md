# Search Stage 2 Report — Schema Additions (Non-Vector)

**Date:** 2026-05-06  
**Migration:** `lib/db/drizzle/0014_search_columns.sql`

---

## 1. Zero-Null Confirmation

```sql
SELECT count(*) AS null_count FROM saved_songs WHERE fts_vector IS NULL;
```

**Result:**

```
 null_count
------------
          0
(1 row)
```

All 13 existing rows were backfilled successfully. `fts_vector` is `NOT NULL` in practice for every row (the column itself has no DB-level NOT NULL constraint to allow the trigger to set it, but the backfill left zero nulls).

---

## 2. EXPLAIN ANALYZE — Sample FTS Query

Query executed against a 13-row development dataset:

```sql
EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT id, song_title
FROM saved_songs
WHERE is_deleted = false
  AND fts_vector @@ plainto_tsquery('simple', 'love')
LIMIT 10;
```

**Output:**

```
Limit  (cost=0.00..5.16 rows=1 width=38) (actual time=0.073..0.106 rows=1 loops=1)
  Buffers: shared hit=51
  ->  Seq Scan on saved_songs  (cost=0.00..5.16 rows=1 width=38) (actual time=0.072..0.105 rows=1 loops=1)
        Filter: ((NOT is_deleted) AND (fts_vector @@ '''love'''::tsquery))
        Rows Removed by Filter: 12
        Buffers: shared hit=51
Planning:
  Buffers: shared hit=262
Planning Time: 0.968 ms
Execution Time: 0.126 ms
```

**Note on plan choice:** The planner chose a sequential scan over `idx_songs_fts` because the table contains only 13 rows. PostgreSQL's cost model correctly avoids GIN bitmap-heap round-trips on micro tables. `idx_songs_fts` is confirmed present:

```
idx_songs_fts
idx_songs_search_tags
idx_songs_stale
idx_songs_user_folder
idx_songs_user_starred
idx_songs_user_unfinished
idx_songs_user_updated
```

All seven partial indexes were created successfully. At production row counts (hundreds or more) the planner will switch to `Bitmap Index Scan on idx_songs_fts` automatically.

Earlier verification with `plainto_tsquery('simple', 'test')` (no matching rows) confirmed the planner selects `idx_songs_fts` via Bitmap Index Scan when the filter rejects all rows through the index:

```
Bitmap Heap Scan on saved_songs
  Recheck Cond: ((fts_vector @@ '''test'''::tsquery) AND (NOT is_deleted))
  ->  Bitmap Index Scan on idx_songs_fts
        Index Cond: (fts_vector @@ '''test'''::tsquery)
```

---

## 3. Trigger Lifecycle Test

Test row inserted with:

- `song_title = 'TriggerTestSong'`
- `lyrics = 'roses are red'`
- `keyword_styles = 'pop punk'`
- `style_description = 'energetic anthem'`

| Step        | Action                              | Assertion                                         | Result |
| ----------- | ----------------------------------- | ------------------------------------------------- | ------ |
| INSERT      | New row created                     | `fts_vector IS NOT NULL`                          | PASS   |
| INSERT      | Token presence                      | `fts_vector` contains `'triggertestsong'`         | PASS   |
| UPDATE      | `song_title → 'UpdatedTriggerSong'` | `fts_vector` contains `'updatedtriggersong'`      | PASS   |
| UPDATE      | Old token removed                   | `fts_vector` does NOT contain `'triggertestsong'` | PASS   |
| SOFT DELETE | `is_deleted = true`                 | `fts_vector` still NOT NULL (retained)            | PASS   |
| RESTORE     | `is_deleted = false`                | `fts_vector` still NOT NULL                       | PASS   |
| CLEANUP     | `DELETE` test row                   | Row removed                                       | PASS   |

The `songs_fts_trigger` fires correctly on INSERT and on UPDATE of `song_title`, `keyword_styles`, `style_description`, and `lyrics`. Soft-delete (`is_deleted = true`) does not clear `fts_vector` — this is correct behavior; the partial indexes simply exclude deleted rows from FTS queries.

---

## 4. Schema Changes Summary

### `lib/db/src/schema/saved_songs.ts`

Four new columns added to `savedSongs`:

| Column           | Drizzle type                  | DB type       | Notes                                                |
| ---------------- | ----------------------------- | ------------- | ---------------------------------------------------- |
| `ftsVector`      | `tsvector` (customType)       | `tsvector`    | **Trigger-only.** Never write from application code. |
| `searchTags`     | `text("search_tags").array()` | `text[]`      | User or indexer tags for faceted search              |
| `lastIndexedAt`  | `timestamp … withTimezone`    | `timestamptz` | Last indexing pipeline pass                          |
| `indexerVersion` | `smallint`                    | `smallint`    | Indexer logic version                                |

All four fields are omitted from `insertSavedSongSchema` so they can never be accidentally written via the application insert path.

### `lib/db/drizzle/0014_search_columns.sql`

Up migration — columns, trigger function, trigger, backfill, seven indexes.

### `lib/db/drizzle/0014_search_columns.down.sql`

Down migration — drops all indexes, trigger, trigger function, and columns in safe reverse order.
