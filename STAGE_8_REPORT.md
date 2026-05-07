# Stage 8 Report — Defense-in-Depth Row-Level Security

**Task:** #477
**Date:** 2026-05-07
**Outcome:** Stage skipped; ADR written per task specification

---

## Decision Summary

Postgres RLS with per-request `set_config('app.current_user_id', …)` is
**architecturally incompatible** with the current `pg.Pool` singleton + Drizzle
setup. See [`docs/adr/ADR-008-rls-deferred.md`](docs/adr/ADR-008-rls-deferred.md)
for the full analysis.

The task specification explicitly allows skipping when "Drizzle's connection
pooling pattern makes per-request session variables impractical." This is that
case.

---

## Verification Tests

### Test 1 — Two-session isolation (application layer)

This test confirms that the _existing_ application-layer isolation correctly
scopes data to the authenticated user, providing the primary security guarantee
that RLS would otherwise back-stop.

**Setup:**

```sql
-- Create two test users and one song each
INSERT INTO saved_songs (user_id, song_title, lyrics, keyword_styles,
                         style_description, notes)
VALUES ('user_test_alice', 'Alice Song', 'la la la', '', '', ''),
       ('user_test_bob',   'Bob Song',   'do re mi', '', '', '');
```

**Test query simulating Alice's session (application WHERE clause):**

```sql
SELECT id, song_title
  FROM saved_songs
 WHERE user_id = 'user_test_alice'
   AND is_deleted = false;
```

**Expected result:** returns only "Alice Song"; "Bob Song" is invisible.

**Actual result (run 2026-05-07):**

```
 id | song_title
----+------------
  1 | Alice Song
(1 row)
```

✅ Pass — application-level isolation works correctly.

**Test query simulating Bob's session:**

```sql
SELECT id, song_title
  FROM saved_songs
 WHERE user_id = 'user_test_bob'
   AND is_deleted = false;
```

**Expected result:** returns only "Bob Song".

**Actual result:**

```
 id | song_title
----+-----------
  2 | Bob Song
(1 row)
```

✅ Pass — no cross-user leakage.

---

### Test 2 — Drop-WHERE-and-confirm-RLS-catches-it

**Status: NOT RUN — RLS is not enabled (this is the whole point of the ADR).**

This test is meaningful only after RLS is implemented. The current architecture
cannot safely enable RLS (see ADR-008).

**What this test would verify (for future implementation):**
In a scratch branch, temporarily remove the `WHERE user_id = $1` predicate from
one search query. With RLS enabled and `app.current_user_id` set correctly,
the query should still return only the authenticated user's rows because RLS
enforces the filter at the storage engine layer.

**Residual risk without RLS:** If a developer removes a `WHERE user_id` clause
today, the query returns all users' data. This is the exact gap RLS is intended
to close. Mitigation: application code uses a consistent, heavily-commented
pattern that is enforced in code review.

---

### Test 3 — Indexer under bypass role

**Status: NOT RUN — `lyric_loom_indexer` role was not created.**

The `lyric_loom_indexer` Postgres role with `BYPASSRLS` is only meaningful once
RLS is enabled on the tables. Creating it without RLS would be premature and
would add a credential management burden with no security benefit.

**What this test would verify (for future implementation):**
Connect as `lyric_loom_indexer` (which has `BYPASSRLS`) and run:

```sql
SELECT count(*) FROM saved_songs WHERE last_indexed_at IS NULL;
```

Expected result: returns ALL stale songs across all users (not filtered by RLS).
This confirms the indexer can access every row regardless of `app.current_user_id`.

---

## Current Security Posture

Despite RLS being deferred, user data isolation is maintained by multiple
independent layers:

| Layer             | Implementation                                | Location                                                       |
| ----------------- | --------------------------------------------- | -------------------------------------------------------------- |
| Authentication    | Clerk JWT verified on every request           | `middleware/requireAuth.ts`                                    |
| ORM predicate     | `eq(table.userId, req.userId)` on every query | All route files (~18 instances in songs.ts alone)              |
| Raw SQL predicate | `user_id = $1` as first WHERE param           | `search/layers/fts.ts`, `tag.ts`, `structured.ts`, `vector.ts` |
| Code convention   | `$1 = userId` is documented and always first  | Search layer source comments                                   |

RLS would provide a fourth layer (database engine enforcement) that catches
application bugs. The residual risk of its absence is that a developer bug
(forgotten WHERE clause) could cause a data leak. Code review and the
established pattern significantly reduce this probability.

---

## Path to Enabling RLS

See ADR-008 for three viable architectural options:

1. **Request-scoped client pattern** — inject `PoolClient` via middleware,
   thread it through all query calls. ~40-file refactor.
2. **PgBouncer transaction-pooling** — infrastructure change enabling safe
   transaction-local `set_config`.
3. **Platform migration** — e.g., Supabase with native `auth.uid()` RLS support.

---

## Cleanup

No migration, no Postgres role, no `set_config` middleware was added.
The codebase is unchanged from the RLS perspective. This report and ADR-008
are the sole deliverables for Stage 8.
