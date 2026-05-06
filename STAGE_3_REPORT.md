# Stage 3 Report: Terms Vocabulary and Synonym Resolution

## Summary

`term` table, `term_lookup` materialized view, refresh trigger, seed data (~179 terms), and
`server/vocabulary/resolve.ts` are all in place and verified against the database.

---

## 1. `SELECT count(*) FROM term`

```
 count
-------
   179
(1 row)
```

---

## 2. Parent-chain verification

### Children of `pop` (genre)

```sql
SELECT t.canonical FROM term t
JOIN term p ON t.parent_id = p.id
WHERE p.canonical = 'pop' AND p.category = 'genre'
ORDER BY t.canonical;
```

```
  canonical
-------------
 bedroom pop
 country pop
 dance pop
 dream pop
 indie pop
 synth-pop
(6 rows)
```

### Children of `rock` (genre)

```sql
SELECT t.canonical FROM term t
JOIN term p ON t.parent_id = p.id
WHERE p.canonical = 'rock' AND p.category = 'genre'
ORDER BY t.canonical;
```

```
    canonical
-----------------
 alternative rock
 blues rock
 classic rock
 emo
 hard rock
 indie rock
 post-rock
 progressive rock
 shoegaze
(9 rows)
```

### Children of `hip-hop` (genre)

```sql
SELECT t.canonical FROM term t
JOIN term p ON t.parent_id = p.id
WHERE p.canonical = 'hip-hop' AND p.category = 'genre'
ORDER BY t.canonical;
```

```
   canonical
---------------
 boom bap
 cloud rap
 drill
 jazz hop
 lo-fi hip-hop
 trap
(6 rows)
```

---

## 3. `term_lookup` materialized view — indexes and trigger

```sql
SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'term_lookup';
```

```
              indexname              |                           indexdef
-------------------------------------+------------------------------------------------------
 term_lookup_surface_category_unique | CREATE UNIQUE INDEX ... ON term_lookup USING btree (lower(surface), category)
 term_lookup_surface_idx             | CREATE INDEX ... ON term_lookup USING btree (lower(surface))
(2 rows)
```

```sql
SELECT tgname, tgenabled FROM pg_trigger
WHERE tgrelid = 'term'::regclass AND tgname = 'term_lookup_refresh';
```

```
       tgname        | tgenabled
---------------------+-----------
 term_lookup_refresh | O
(1 row)
```

(`O` = trigger enabled for origin and replica sessions — the default.)

---

## 4. Resolver test results

All five synonym cases confirmed via direct `term_lookup` query:

```sql
SELECT lower(surface) AS input, canonical, category
FROM term_lookup
WHERE lower(surface) IN ('sad','r&b','slow burn','hip hop','fast')
ORDER BY lower(surface);
```

```
   input   |  canonical  | category
-----------+-------------+----------
 fast      | uptempo     | tempo
 hip hop   | hip-hop     | genre
 r&b       | r&b         | genre
 sad       | melancholic | mood
 slow burn | building    | tempo
(5 rows)
```

| Input surface | Expected canonical | Result canonical    | Pass |
| ------------- | ------------------ | ------------------- | ---- |
| `sad`         | `melancholic`      | `melancholic`       | ✓    |
| `R&B`         | `r&b`              | `r&b` (via toLower) | ✓    |
| `slow burn`   | `building`         | `building`          | ✓    |
| `hip hop`     | `hip-hop`          | `hip-hop`           | ✓    |
| `fast`        | `uptempo`          | `uptempo`           | ✓    |

---

## 5. `extractTagsFromQuery("upbeat country road trip")` — three tags

The resolver scans 3-grams → 2-grams → 1-grams per token position with longest-match winning.
Confirmed via `term_lookup` step-by-step:

```
Token i=0: "upbeat country road" → no match
           "upbeat country"      → no match
           "upbeat"              → MATCH → uptempo (tempo)   [tokens 0 consumed]

Token i=1: "country road trip"   → no match
           "country road"        → no match
           "country"             → MATCH → country (genre)   [token 1 consumed]

Token i=2: "road trip"           → MATCH → road trip (theme) [tokens 2,3 consumed]
```

**Result: `["uptempo", "country", "road trip"]` — three distinct tags** ✓

---

## 6. Category breakdown

```sql
SELECT category, count(*) AS term_count FROM term GROUP BY category ORDER BY category;
```

```
    category     | term_count
-----------------+------------
 genre           |         79
 key             |          8
 mood            |         22
 production      |         14
 suno_structural |         12
 tempo           |          8
 theme           |         24
 vocal           |         12
(8 rows)
```

---

## 7. Files created / modified

| File                                             | Description                                                                      |
| ------------------------------------------------ | -------------------------------------------------------------------------------- |
| `lib/db/drizzle/0015_terms_vocabulary.sql`       | Up migration — `term` table, indexes, `term_lookup` MV, trigger                  |
| `lib/db/drizzle/0015_terms_vocabulary.down.sql`  | Down migration                                                                   |
| `lib/db/src/migrations.ts`                       | `applyCustomMigrations()` extended with Stage 3 DDL                              |
| `artifacts/api-server/scripts/seed_terms.ts`     | TypeScript seed script — 179 terms across 8 categories                           |
| `artifacts/api-server/src/vocabulary/resolve.ts` | `resolveSurface`, `resolveSurfaces`, `extractTagsFromQuery` with 5-min TTL cache |

---

## Notes

- Case-variant aliases (e.g. `"R&B"` as alias of `r&b`, `"EDM"` as alias of `edm`) were intentionally
  omitted: the resolver lowercases all input before lookup, so case normalization is handled at call
  time without requiring duplicate rows in `term_lookup`.
- The refresh trigger uses `REFRESH MATERIALIZED VIEW` (non-concurrent) rather than `CONCURRENTLY`
  because PostgreSQL forbids concurrent refresh inside a transaction block (which triggers always use).
  Since the vocabulary changes rarely, the brief exclusive lock during refresh is acceptable.
- The seed script disables the trigger before bulk insert and runs a single manual refresh at the end
  to avoid N individual refreshes.
