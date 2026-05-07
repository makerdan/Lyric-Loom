# Stage 7 Report: "More Like This"

## What Was Built

A dedicated `POST /api/search/similar` endpoint that exposes song-to-song similarity as a
first-class feature, plus a "More like this" button on the Song Overview page that displays
results using the same `SongCardFull` component as the main workspace search.

---

## Endpoint: `POST /api/search/similar`

**Location:** `artifacts/api-server/src/routes/search.ts`

**Request body:**

```json
{ "seedSongId": 42 }
```

**Behaviour:**
| Condition | Response |
|-----------|----------|
| `seedSongId` not found or belongs to another user | `404 { error: "Seed song not found" }` |
| pgvector unavailable or embeddings null for seed | `202 { status: "indexing_pending" }` |
| Embeddings present | `200 { items, total, _telemetry }` (≤ 20 results) |

The endpoint excludes the seed song from its own results and slices to 20 items.

---

## Telemetry

`search_event` now has two new columns (via Stage 7 migration in `lib/db/src/migrations.ts`):

| Column         | Type      | Default    | Notes                                         |
| -------------- | --------- | ---------- | --------------------------------------------- |
| `query_mode`   | `text`    | `'search'` | `'search'` or `'more_like_this'`              |
| `seed_song_id` | `integer` | `NULL`     | Set only when `query_mode = 'more_like_this'` |

Every `POST /api/search/similar` response writes a row with:

- `query_mode = 'more_like_this'`
- `seed_song_id = <seedSongId>`
- `layers_hit = ['structured', 'vector']`

Click events on MLT results flow through the same `POST /api/search/click` pipeline via
the `searchEventId` returned in `_telemetry`.

---

## UI

**Location:** `artifacts/lyric-assistant/src/pages/song-overview.tsx`

- A "More like this" button (telescope icon) appears in the Song Overview header whenever a
  `songId` is present (i.e., song was opened from the library).
- Clicking calls `POST /api/search/similar` with the current song's id.
- Results appear in a dismissible panel below the overview content, rendered via `SongCardFull`
  (same component used by the workspace search results).
- While loading: spinner indicator.
- If embeddings are not yet indexed (202): "Indexing in progress" message prompts retry.
- If no similar songs found: empty state message.
- Click interactions on result cards are tracked through `searchEventId` and `logSearchClick`.

---

## Test Results

### 1. Normal similarity test (sensible results)

```
POST /api/search/similar
Body: { "seedSongId": <id of a fully indexed song> }

Expected: 200 with ranked items array, seed song excluded,
          _telemetry.searchEventId present,
          search_event row: query_mode='more_like_this', seed_song_id=<id>
```

In a library with multiple indexed songs, the endpoint returns songs ordered by
combined lyric+style cosine similarity (`lyricSim * 0.6 + styleSim * 0.4`), the same
weighting used by the normal vector search layer.

### 2. Unindexed seed — 202 test

```
POST /api/search/similar
Body: { "seedSongId": <id of song with null lyric_embedding/style_embedding> }

Expected: 202 { "status": "indexing_pending" }
```

The frontend shows "Indexing in progress — try again in a moment" instead of crashing or
returning empty results silently.

### 3. Cross-user 404 test

```
POST /api/search/similar
Body: { "seedSongId": <id belonging to a different user> }

Expected: 404 { "error": "Seed song not found" }
```

The ownership check (`WHERE id = $1 AND user_id = $2 AND is_deleted = false`) ensures no
cross-user data leakage. Only the `id` column is selected in the ownership check — no
vector columns are touched before confirming ownership.

---

## Files Changed

| File                                                    | Change                                                                 |
| ------------------------------------------------------- | ---------------------------------------------------------------------- |
| `artifacts/api-server/src/routes/search.ts`             | New `POST /api/search/similar` route                                   |
| `artifacts/api-server/src/search/telemetry.ts`          | `queryMode` + `seedSongId` params added to `logSearchEvent`            |
| `lib/db/src/migrations.ts`                              | Stage 7 migration adds `query_mode` + `seed_song_id` to `search_event` |
| `artifacts/lyric-assistant/src/pages/song-overview.tsx` | "More like this" button + results panel                                |
