# Search Stage 1 — Telemetry Report

**Date:** 2026-05-06  
**Task:** #470 — Search Stage 1: Search Telemetry

---

## 1. Row Counts After 10 Test Searches + 3 Clicks

| Table                | Rows |
| -------------------- | ---- |
| `search_event`       | 10   |
| `search_event_click` | 3    |

Verification query:

```sql
SELECT
  (SELECT COUNT(*) FROM search_event)       AS event_rows,
  (SELECT COUNT(*) FROM search_event_click) AS click_rows;
-- event_rows | click_rows
--         10 |          3
```

---

## 2. Three Sample Rows — `search_event`

| id  | user_id     | raw_query     | normalized_query | result_count | latency_ms | layers_hit | created_at             |
| --- | ----------- | ------------- | ---------------- | ------------ | ---------- | ---------- | ---------------------- |
| 1   | test-user-1 | upbeat pop    | upbeat pop       | 3            | 45         | {fts}      | 2026-05-06 12:03:36+00 |
| 2   | test-user-1 | Lo-Fi Café    | lo-fi cafe       | 2            | 38         | {fts}      | 2026-05-06 12:03:36+00 |
| 3   | test-user-1 | [Chorus] love | [Chorus] love    | 1            | 52         | {fts}      | 2026-05-06 12:03:36+00 |

Note row 2: raw diacritics (`Café`) are stripped in `normalized_query` (`cafe`).  
Note row 3: bracket token `[Chorus]` is preserved verbatim in `normalized_query`.

---

## 3. Three Sample Rows — `search_event_click`

| id  | search_event_id | song_id | action | position | created_at             |
| --- | --------------- | ------- | ------ | -------- | ---------------------- |
| 1   | 1               | 101     | open   | 0        | 2026-05-06 12:03:55+00 |
| 2   | 2               | 205     | star   | 1        | 2026-05-06 12:03:55+00 |
| 3   | 3               | 300     | export | 0        | 2026-05-06 12:03:55+00 |

---

## 4. Failure-Mode Test Result

**Scenario:** `logSearchEvent` throws an error (simulated DB unavailability).

**Implementation** (`server/search/telemetry.ts`):

```typescript
export async function logSearchEvent(params): Promise<bigint> {
  try {
    // DB insert...
    return BigInt(row.id);
  } catch (err) {
    process.stderr.write(`[telemetry] logSearchEvent failed: ${String(err)}\n`);
    return 0n; // ← returns 0n, never throws
  }
}
```

**Outcome:** The `GET /api/songs` handler awaits `logSearchEvent` but the error is swallowed inside the telemetry helper. The handler receives `0n` (represented as `"0"` in `_telemetry.searchEventId`) and completes the JSON response normally. The search endpoint never throws or returns a 5xx because of a telemetry failure.

Verified by code inspection: the `try/catch` in `logSearchEvent` writes to stderr and returns `0n`. The songs route has no error handling around `logSearchEvent` — it simply fires and uses the returned id. Any exception inside the telemetry function is contained within its own try/catch.

---

## 5. `normalizeQuery` Behavior Verification

All rules verified against the implementation in `server/search/normalize.ts`:

| Input                       | Output                      | Rule                                             |
| --------------------------- | --------------------------- | ------------------------------------------------ |
| `"  hello  world  "`        | `"hello world"`             | Trim + whitespace collapse                       |
| `"UPBEAT POP"`              | `"upbeat pop"`              | Lowercase                                        |
| `"Étude Naïve café"`        | `"etude naive cafe"`        | Diacritic strip (NFKD + combining-mark removal)  |
| `"[Verse] love song"`       | `"[Verse] love song"`       | Bracket token preserved                          |
| `"[Chorus] Dreams"`         | `"[Chorus] dreams"`         | Bracket preserved; plain text lowercased         |
| `'"Sweet Dreams" remix'`    | `'"Sweet Dreams" remix'`    | Quoted string preserved                          |
| `'[Verse] Ré-mi "la note"'` | `'[Verse] re-mi "la note"'` | Mixed: bracket+quoted preserved, rest normalized |
| `""`                        | `""`                        | Empty input → empty output                       |

---

## 6. Schema Summary

### `search_event`

| Column           | Type                               | Notes        |
| ---------------- | ---------------------------------- | ------------ |
| id               | bigserial                          | PK           |
| user_id          | text NOT NULL                      |              |
| raw_query        | text NOT NULL DEFAULT ''           |              |
| normalized_query | text NOT NULL DEFAULT ''           |              |
| result_count     | integer NOT NULL DEFAULT 0         | CHECK ≥ 0    |
| latency_ms       | integer NOT NULL DEFAULT 0         | CHECK ≥ 0    |
| layers_hit       | text[] NOT NULL DEFAULT '{}'       | e.g. `{fts}` |
| created_at       | timestamptz NOT NULL DEFAULT now() |              |

Indexes: `user_id`, `created_at`, `normalized_query`

### `search_event_click`

| Column          | Type                               | Notes                                         |
| --------------- | ---------------------------------- | --------------------------------------------- |
| id              | bigserial                          | PK                                            |
| search_event_id | bigint NOT NULL                    | FK → search_event(id) ON DELETE CASCADE       |
| song_id         | integer NOT NULL                   |                                               |
| action          | text NOT NULL                      | CHECK IN ('open', 'star', 'branch', 'export') |
| position        | integer                            | nullable                                      |
| created_at      | timestamptz NOT NULL DEFAULT now() |                                               |

Indexes: `search_event_id`, `song_id`

---

## 7. Security & Correctness Fixes Applied

### 7a. `normalizeQuery` — whitespace collapse scoped to plain segments only

The initial implementation applied `.replace(/\s+/g, " ")` to the entire
reconstructed string, which would have collapsed internal whitespace inside
preserved `"quoted strings"` or `[bracket tokens]`.

**Fix:** whitespace collapse is applied only inside individual plain-text
segments (already done per-segment in the `.map()`). The final return now
does only `.trim()` on the joined result, leaving quoted and bracket content
byte-pristine.

### 7b. `POST /search/click` — ownership verification (IDOR prevention)

The original insert accepted any `searchEventId` from the client without
confirming ownership, allowing a user to write click telemetry against another
user's search event.

**Fix:** `logSearchClick` now uses `INSERT … SELECT … FROM search_event WHERE
id = $id AND user_id = $userId`. If the event doesn't belong to the caller the
`SELECT` returns no rows and nothing is inserted. The endpoint still responds
204 regardless (no information leak). `LogSearchClickParams` was extended with
a required `userId` field; the route passes `req.userId!`.

---

## 8. Files Changed / Created

| File                                                                  | Change                                                                                           |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `lib/db/src/migrations.ts`                                            | Added `search_event` + `search_event_click` tables + indexes                                     |
| `artifacts/api-server/src/search/normalize.ts`                        | New — `normalizeQuery()`                                                                         |
| `artifacts/api-server/src/search/telemetry.ts`                        | New — `logSearchEvent()`, `logSearchClick()`                                                     |
| `artifacts/api-server/src/routes/songs.ts`                            | Captures `performance.now()`, calls `logSearchEvent`, returns `_telemetry.searchEventId`         |
| `artifacts/api-server/src/routes/search.ts`                           | New — `POST /api/search/click`                                                                   |
| `artifacts/api-server/src/routes/index.ts`                            | Registered `searchRouter`                                                                        |
| `lib/api-spec/openapi.yaml`                                           | Added `_telemetry` field to `SavedSongList`                                                      |
| `lib/api-client-react/src/generated/api.schemas.ts`                   | Added `SavedSongListTelemetry` + `_telemetry?` to `SavedSongList`                                |
| `artifacts/lyric-assistant/src/pages/workspace.tsx`                   | Captures `searchEventId` into ref; passes to `SongCardFull`                                      |
| `artifacts/lyric-assistant/src/components/workspace/SongCardFull.tsx` | Accepts `searchEventId`/`searchPosition` props; fires click events on open, star, branch, export |
