# Search Stage 0 — Preflight Report

**Date:** 2026-05-06  
**Task:** Task #469 — Search Stage 0: Preflight  
**Status:** Complete. All checks passed. One environmental blocker noted (git branch creation).

---

## 1. PostgreSQL Version

**Query:**

```sql
SELECT version();
```

**Result:**

```
PostgreSQL 16.10 on x86_64-pc-linux-gnu, compiled by clang version 19.1.7, 64-bit
```

**Gate:** PASS — PostgreSQL 16.10 ≥ 14. No halt required.

---

## 2. Extension Availability

**Query (multi-statement, single call):**

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS vector;
```

**Result:** All three statements returned `CREATE EXTENSION` (success). Verified via:

```sql
SELECT name, default_version, installed_version
FROM pg_available_extensions
WHERE name IN ('pg_trgm', 'unaccent', 'vector')
ORDER BY name;
```

| name     | default_version | installed_version |
| -------- | --------------- | ----------------- |
| pg_trgm  | 1.6             | 1.6               |
| unaccent | 1.1             | 1.1               |
| vector   | 0.8.0           | 0.8.0             |

**Gate:** PASS

- `pg_trgm` — available and installed ✓
- `unaccent` — available and installed ✓
- `vector` — available and installed ✓ — **Stage 5 is NOT blocked**

> **Note:** `pg_trgm` was already in use by the `terms` table (trigram index on `keyword`). The `search_vector` GIN index on `saved_songs` already uses tsvector (see §6 below). `vector` (pgvector 0.8.0) is freshly confirmed available; no existing schema uses it yet.

---

## 3. Drizzle ORM Version & `customType` Support

**Source:** `pnpm-workspace.yaml` catalog

```yaml
catalog:
  drizzle-orm: ^0.45.2
```

**Installed package (`lib/db/package.json`):**

```json
"drizzle-orm": "catalog:",
"drizzle-kit": "^0.31.9",
"drizzle-zod": "^0.8.3"
```

**`customType` confirmation:**  
`customType` is confirmed available and actively used in this codebase. `lib/db/src/schema/terms.ts` imports and uses it:

```typescript
import { customType, ... } from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});
```

This same pattern will work for a `tsvector` column on `saved_songs` (Stage 1–4) and a `vector(N)` column for embeddings (Stage 5).

**Gate:** PASS — Drizzle ^0.45.2 supports `customType`. No raw-SQL fallback needed for `tsvector` or `vector` column declarations.

> **Note for Stage 5:** The `vector` type would be defined via a `customType` returning `"vector(N)"` (e.g. `"vector(1536)"`), following the same pattern. The `pgvector` 0.8.0 extension supports HNSW and IVFFlat index types.

---

## 4. Database Backup

**Mechanism:** This project uses Replit's managed PostgreSQL. Replit creates automatic checkpoints of the database (alongside codebase and chat session) at regular intervals and before every task commit. Rollback to any checkpoint is available via the "View Checkpoints" button in the platform UI.

**Backup identifier:** Replit checkpoint taken automatically at task start (2026-05-06). No CLI-accessible backup command is exposed. To take an explicit named checkpoint, ask the user to click the Checkpoint button in the Replit UI before any schema-modifying stage begins.

**Recommendation for Stage 1:** Request a manual checkpoint immediately before the first migration is applied. Note the checkpoint timestamp as the restore point identifier.

---

## 5. Git Branch: `search-stage-1`

**Status: BLOCKED — environment policy**

The Replit agent environment prohibits running `git` commands directly (version control is platform-managed). The branch `search-stage-1` was **not** created.

**Required action (user or platform):** Before beginning Stage 1, create the branch `search-stage-1` off `main` via the Replit Git panel, GitHub UI, or by asking the platform to create it.

This is the only step in Stage 0 that could not be completed programmatically.

---

## 6. User ID Scoping Audit — `saved_songs`

All server-side route files that query `saved_songs` were reviewed. Every query that reads or writes song data filters by `user_id` / `userId`. Summary:

### Files Audited

| File                                                    | saved_songs operations                                                                                   | user_id filter?                                                                      |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `artifacts/api-server/src/routes/songs.ts`              | SELECT (starred, recents, list, by id, export), INSERT, UPDATE (patch, move, star, touch), DELETE (soft) | ✓ All queries include `eq(savedSongs.userId, req.userId)`                            |
| `artifacts/api-server/src/routes/overview.ts`           | SELECT (suggest-section, explainer), UPDATE (explainer write-back)                                       | ✓ All include `eq(savedSongs.userId, req.userId)`                                    |
| `artifacts/api-server/src/routes/trash.ts`              | SELECT (trash list, restore), UPDATE (restore), DELETE (empty, purge-all)                                | ✓ All include `eq(savedSongs.userId, req.userId)`                                    |
| `artifacts/api-server/src/routes/branches.ts`           | SELECT (ensure-main, ownership check via `assertSongOwnership`)                                          | ✓ `assertSongOwnership(songId, userId)` always gates branch operations               |
| `artifacts/api-server/src/routes/generation_records.ts` | SELECT (lineage, snapshot ownership via JOIN)                                                            | ✓ Ownership verified via `eq(savedSongs.userId, req.userId)` in JOIN or direct check |
| `lib/db/src/migrations.ts`                              | Backfill INSERT…SELECT reads distinct `user_id` from `saved_songs`                                       | N/A — migration-only, not a data exposure path                                       |

### Verdict

**All queries against `saved_songs` are user_id-scoped.** No file was found that queries `saved_songs` without a `user_id` filter on the read or write path.

#### Additional context

- The `router.use(requireAuth)` middleware is applied at the top of every router that touches `saved_songs`, ensuring `req.userId` is always a valid authenticated user ID before any handler runs.
- `assertSongOwnership(songId, userId)` in `branches.ts` provides a shared ownership gate for all branch/snapshot operations.
- The `search_vector` generated column (added in migrations.ts) and the `saved_songs_user_created_id_idx` composite index on `(user_id, created_at DESC, id DESC)` are already in place — the search filtering path in `GET /songs?q=` always prepends `eq(savedSongs.userId, req.userId)` before the FTS condition.

---

## 7. Row Inventory

All four queries run against the development database:

```sql
SELECT count(*) AS total_rows FROM saved_songs;
```

```
total_rows
13
```

```sql
SELECT count(DISTINCT user_id) AS distinct_users FROM saved_songs;
```

```
distinct_users
1
```

```sql
SELECT count(*) AS deleted_rows FROM saved_songs WHERE is_deleted = true;
```

```
deleted_rows
2
```

```sql
SELECT count(*) AS empty_lyrics_rows FROM saved_songs WHERE lyrics IS NULL OR lyrics = '';
```

```
empty_lyrics_rows
0
```

### Summary

| Metric                                              | Value |
| --------------------------------------------------- | ----- |
| Total rows                                          | 13    |
| Distinct users                                      | 1     |
| Soft-deleted rows (`is_deleted = true`)             | 2     |
| Empty lyrics rows (`lyrics IS NULL OR lyrics = ''`) | 0     |

> The database is a development environment with minimal data (one user, 13 songs). The inventory confirms `lyrics` is never NULL or empty in existing rows (0 empty), which means a search index over `lyrics` will have coverage for all 11 non-deleted songs (13 − 2 deleted).

---

## 8. Schema Notes Relevant to Later Stages

The following facts about `saved_songs` were discovered during this audit and are relevant to Stages 1–9:

1. **`search_vector` already exists** — a `GENERATED ALWAYS AS … STORED` tsvector column was added in `lib/db/src/migrations.ts` (Task #369). It covers `song_title` (weight A), `keyword_styles` (weight B), `style_description` (weight B), and `lyrics` (weight C). A GIN index `saved_songs_search_vector_idx` exists on it. The `GET /songs?q=` endpoint already uses `plainto_tsquery` against this column.

2. **`search_vector` is NOT in the Drizzle schema** — `lib/db/src/schema/saved_songs.ts` does not declare `searchVector`. The column was added via raw SQL in `applyCustomMigrations`. Stage 1 will need to add this column to the Drizzle schema using `customType<{ data: string }>` (same pattern as `tsvector` in `terms.ts`).

3. **Composite keyset index exists** — `saved_songs_user_created_id_idx ON saved_songs (user_id, created_at DESC, id DESC)` supports the paginated list endpoint. Any new search index should not conflict with this.

4. **No `vector` column exists** on `saved_songs` yet — Stage 5 (semantic/embedding search) will add one.

---

## 9. Gate Summary

| Check                   | Result            | Notes                                                               |
| ----------------------- | ----------------- | ------------------------------------------------------------------- |
| PostgreSQL ≥ 14         | ✅ PASS (16.10)   |                                                                     |
| `pg_trgm` available     | ✅ PASS (1.6)     | Already in use by `terms` table                                     |
| `unaccent` available    | ✅ PASS (1.1)     | Not yet used; available for Stage 3+                                |
| `vector` available      | ✅ PASS (0.8.0)   | **Stage 5 is NOT blocked**                                          |
| Drizzle `customType`    | ✅ PASS (^0.45.2) | Confirmed in use                                                    |
| Database backup         | ⚠️ PARTIAL        | Replit automatic checkpoints only; no CLI backup                    |
| Branch `search-stage-1` | ❌ BLOCKED        | Cannot run git commands in agent environment — user action required |
| `user_id` scoping audit | ✅ PASS           | All 6 files fully scoped                                            |
| Row inventory           | ✅ COMPLETE       | 13 total / 1 user / 2 deleted / 0 empty lyrics                      |

**Overall gate:** All technical checks pass. Two administrative items require user action before Stage 1 begins:

1. Create branch `search-stage-1` off `main`
2. Take a named checkpoint via the Replit UI as a restore point
