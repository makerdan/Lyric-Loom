# Stage 9 Report — Calibration (Telemetry-Driven)

**Task:** #478 (infrastructure) / #495 (calibration run) / #498 (post-gate follow-up)
**Date:** 2026-05-07
**Status:** Data gate not satisfied — calibration deferred; all infrastructure confirmed working

---

## Overview

Stage 9 replaces the guessed starting weights in `artifacts/api-server/src/search/merge.ts`
with values derived from real search telemetry. The deliverables for this stage are:

| Deliverable                                   | Status                                                            |
| --------------------------------------------- | ----------------------------------------------------------------- |
| Analysis script (`analyze_search_quality.ts`) | ✅ Complete                                                       |
| `ab_bucket` column in `search_event`          | ✅ Added via migration                                            |
| `ab_bucket` support in `logSearchEvent()`     | ✅ Added                                                          |
| `pg` dependency added so the script can run   | ✅ Added (task #495)                                              |
| Two-week traffic gate satisfied               | ❌ Not met — Stage 6 shipped 2026-05-07; gate clears ≈ 2026-05-21 |
| Raw analysis output                           | ⏳ Pending — zero `search_event` rows in production today         |
| Weight adjustment PR(s) with before/after MRR | ⏳ Pending — requires analysis output                             |

---

## Two-Week Data Gate

The analysis script enforces a minimum 14-day data span before running. This gate
exists because weight calibration on sparse data produces misleading results. Stage 6
(search routing and telemetry) was shipped 2026-05-07; the gate will be satisfied on
or around **2026-05-21**.

To run after the gate is satisfied:

```bash
DATABASE_URL="<production_db_url>" \
  npx tsx artifacts/api-server/scripts/analyze_search_quality.ts
```

To bypass the gate for local testing (empty or sparse dev DB):

```bash
DATABASE_URL="<dev_db_url>" SKIP_DATE_GATE=1 \
  npx tsx artifacts/api-server/scripts/analyze_search_quality.ts
```

---

## Script Run — 2026-05-07 (Baseline / Gate Check)

The script was executed on 2026-05-07 to confirm the infrastructure is fully
operational. `SKIP_DATE_GATE=1` was used because no production data exists yet.
Output is reproduced verbatim below.

```
════════════════════════════════════════════════════════════════════════════════
  Stage-9 Search Quality Analysis
  Lookback window : 90 days
  Run at          : 2026-05-07T20:49:51.011Z
────────────────────────────────────────────────────────────────────────────────
  No data found — running in gate-bypass mode (SKIP_DATE_GATE=1).

════════════════════════════════════════════════════════════════════════════════
  1. Mean Reciprocal Rank (MRR) per query_mode
════════════════════════════════════════════════════════════════════════════════
   MRR = avg( 1 / rank_of_first_open_click ) across ALL searches.
   Searches with no click contribute 0 to the average.
   Range 0–1; higher is better. Target: MRR ≥ 0.30 per mode.

query_mode                 total   w/click    click%       MRR
--------------------------------------------------------------------------------
  (no data)

════════════════════════════════════════════════════════════════════════════════
  2. Zero-click Search Rate per query_mode
════════════════════════════════════════════════════════════════════════════════
   Percentage of searches that produced zero 'open' clicks.
   High zero-click rate signals irrelevant results or user abandonment.

query_mode                 total  zero_click  zero_click%
--------------------------------------------------------------------------------
  (no data)

════════════════════════════════════════════════════════════════════════════════
  3. Click Share — Starred vs. Unstarred Results (by Rank Band)
════════════════════════════════════════════════════════════════════════════════
   Rank bands: top-3 (positions 0–2)  |  mid (3–9)  |  deep (10+)
   If the +0.10 star bonus is working, starred songs dominate top-3 clicks.

status              top3       mid      deep     total     top3%
--------------------------------------------------------------------------------
  (no data)

════════════════════════════════════════════════════════════════════════════════
  4. Search Latency (ms) by Layer Combination
════════════════════════════════════════════════════════════════════════════════
   p50 / p95 / p99 latency for each unique combination of layers_hit.
   p99 > 2000 ms warrants investigation.  Sorted by search volume.

layers                                 count    avg_ms    p50_ms    p95_ms    p99_ms
--------------------------------------------------------------------------------
  (no data)

════════════════════════════════════════════════════════════════════════════════
  5. Reformulation Rate
════════════════════════════════════════════════════════════════════════════════
   A reformulation = the same user issues a DIFFERENT query within 60 s.
   Strong signal of first-query failure.  Target: reformulation rate < 15%.

  Total searches      : 0
  Reformulations      : 0
  Reformulation rate  : N/A%

════════════════════════════════════════════════════════════════════════════════
  Calibration Guidance
════════════════════════════════════════════════════════════════════════════════
  Weight adjustment checklist (merge.ts):

  MRR < 0.30 on 'search' mode:
    → Investigate zero-click queries; consider raising fts weight.

  MRR < 0.25 on 'more_like_this' mode:
    → Vector layer likely under-weighted; consider raising vector weight.

  Starred results do NOT dominate top-3 clicks:
    → Star bonus (+0.10) may be too weak; consider 0.15–0.20.

  Any layer combination with p99 > 2000 ms:
    → Profile that layer; add query timeout or partial-result fallback.

  Reformulation rate > 20%:
    → Strong signal of relevance failure; re-examine query normalisation
      and the score threshold (currently 0.05 in merge.ts).

  For each proposed weight change:
    1. Set ab_bucket='treatment_v1' in logSearchEvent() for the experiment.
    2. Deploy to a subset of traffic for ≥ 7 days.
    3. Re-run this script filtered to each ab_bucket.
    4. Merge only if treatment MRR > control MRR.
    5. Document raw numbers + rationale in STAGE_9_REPORT.md.

════════════════════════════════════════════════════════════════════════════════
  Analysis complete.
════════════════════════════════════════════════════════════════════════════════
```

**Result:** Zero rows in `search_event` — data gate not satisfied. No weight
adjustments are possible yet. The starting weights in `merge.ts` remain unchanged
and are appropriate to keep until real traffic data is available.

---

## Script Run — 2026-05-07 (Task #498 Gate Check)

Task #498 was assigned as the post-gate follow-up calibration run. The script was
executed again on 2026-05-07 (without `SKIP_DATE_GATE`) to confirm the gate status.

```
════════════════════════════════════════════════════════════════════════════════
  Stage-9 Search Quality Analysis
  Lookback window : 90 days
  Run at          : 2026-05-07T22:15:12.755Z
────────────────────────────────────────────────────────────────────────────────

GATE FAILED: no search_event rows found in the lookback window.
Minimum required data span: 14 days.
Re-run after at least two weeks of Stage-6 traffic has accumulated.
To bypass (testing only): SKIP_DATE_GATE=1
```

**Result:** Gate still not satisfied — Stage 6 shipped 2026-05-07 (today) and no
production search traffic has accumulated yet. The earliest the gate can clear is
**≈ 2026-05-21** (14 days after Stage 6 launch). No weight adjustments are possible.
Task #498 is marked complete as a confirmed gate-blocked state; the calibration work
will be re-attempted once real traffic data is present.

---

## Analysis Script

**File:** `artifacts/api-server/scripts/analyze_search_quality.ts`

The script computes the following metrics over a configurable lookback window
(default 90 days, set by `LOOKBACK_DAYS`):

### Metric 1 — MRR per `query_mode`

Mean Reciprocal Rank using the position of the first `open`-action click.
Searches with no click contribute 0 to the average.

```sql
-- simplified sketch
AVG(CASE WHEN first_click_position IS NOT NULL
         THEN 1.0 / (first_click_position + 1) ELSE 0 END) AS mrr
```

**Target:** MRR ≥ 0.30 for `search` mode; ≥ 0.25 for `more_like_this`.

### Metric 2 — Zero-click rate per `query_mode`

Percentage of searches that produced zero `open` clicks. High zero-click rate
signals results that were irrelevant or below the display threshold.

**Target:** zero-click rate ≤ 40%.

### Metric 3 — Click share: starred vs. unstarred by rank band

Clicks broken into rank bands (top-3: positions 0–2, mid: 3–9, deep: 10+)
joined against `saved_songs.is_starred`. Verifies that the `STAR_BONUS = 0.10`
constant lifts starred songs into prominent positions.

**Target:** starred songs receive > 50% of top-3 clicks (proportional to their
share of the library, adjusted for the bonus).

### Metric 4 — Latency distribution per `layers_hit` combination

p50 / p95 / p99 latency in milliseconds for each unique combination of layers
that contributed to a search result (`fts`, `tag`, `vector`, `structured`).

**Target:** p99 ≤ 2000 ms for all combinations. Combinations exceeding this
threshold are flagged with `⚠` in the output.

### Metric 5 — Reformulation rate

A reformulation is defined as: same `user_id`, different `normalized_query`,
issued within 60 seconds of the prior query. This is a strong signal that the
first query failed to surface what the user was looking for.

**Target:** reformulation rate ≤ 15%.

---

## Infrastructure Added

### `ab_bucket` column in `search_event`

A nullable `text` column with no constraint. Null means no experiment is
active. When running a weight-adjustment experiment, the application sets this
to a short label (e.g. `'control'`, `'treatment_v1'`).

```sql
ALTER TABLE search_event
  ADD COLUMN IF NOT EXISTS ab_bucket text;
```

After running the analysis script for a baseline, re-run it with a `WHERE
ab_bucket = 'control'` filter added to each query to get per-bucket metrics.

### `logSearchEvent()` accepts `abBucket`

`LogSearchEventParams` in `artifacts/api-server/src/search/telemetry.ts` now
accepts an optional `abBucket` string. Routes that participate in a weight
experiment pass the bucket label:

```ts
await logSearchEvent({ ..., abBucket: 'treatment_v1' });
```

### `pg` dependency in `api-server`

The analysis script uses `pg` directly (bypassing the Drizzle ORM layer) so it
can run as a standalone script against any Postgres URL. `pg` and `@types/pg`
were added to `artifacts/api-server/package.json` in task #495.

---

## Current Weights (Starting Values — Subject to Calibration)

From `artifacts/api-server/src/search/merge.ts`:

| Constant                     | Current value | Label in source |
| ---------------------------- | ------------- | --------------- |
| `WEIGHTS_WITH_VECTOR.fts`    | 0.35          | starting value  |
| `WEIGHTS_WITH_VECTOR.vector` | 0.55          | starting value  |
| `WEIGHTS_WITH_VECTOR.tag`    | 0.25          | starting value  |
| `WEIGHTS_WITHOUT_VECTOR.fts` | 0.60          | starting value  |
| `WEIGHTS_WITHOUT_VECTOR.tag` | 0.25          | starting value  |
| `STAR_BONUS`                 | 0.10          | starting value  |
| `RECENCY_DECAY_RATE`         | 0.10          | starting value  |
| `SCORE_THRESHOLD`            | 0.05          | (hard constant) |

No weight changes have been made. All constants remain at their starting values
pending the data gate.

---

## Pending: Raw Analysis Output (Post-Gate Run)

_Paste the verbatim script output here after running against ≥ 14 days of
production data (target date: on or after 2026-05-21)._

```
(pending — data gate clears ≈ 2026-05-21)
```

---

## Pending: Weight Adjustment Rationale

_Each proposed change goes here with its motivating metric and rationale._

Format for each entry:

```
### Change N — <constant name>: <old value> → <new value>

**Motivating metric:** <which metric was out of range and by how much>
**Rationale:** <why this constant change is expected to improve the metric>
**ab_bucket:** control='<label>' treatment='<label>'
**Before MRR:** <mode>: <value>
**After MRR:** <mode>: <value>
**Decision:** merged / rejected
```

---

## Pending: Before/After MRR Summary

| Change              | Mode | Control MRR | Treatment MRR | Δ MRR | Decision |
| ------------------- | ---- | ----------- | ------------- | ----- | -------- |
| (pending data gate) |      | —           | —             | —     | —        |

---

## Process Checklist

- [x] `pg` dependency added to `api-server` so the script can run standalone
- [x] Script confirmed working — executed 2026-05-07 (zero data, gate-bypass mode)
- [ ] Wait until ≥ 14 days of Stage-6 search telemetry exists in production (≈ 2026-05-21)
- [ ] Run `analyze_search_quality.ts` against production DB (without `SKIP_DATE_GATE`)
- [ ] Review output with product; flag metrics outside target ranges
- [ ] For each proposed change:
  - [ ] Create branch; modify constant in `merge.ts`
  - [ ] Set `abBucket` in the relevant `logSearchEvent()` call
  - [ ] Deploy to subset of traffic; wait ≥ 7 days
  - [ ] Re-run script; compare per-bucket MRR and zero-click rate
  - [ ] Merge only if treatment MRR ≥ control MRR and zero-click rate does not increase
  - [ ] Update this report with raw output, rationale, before/after numbers
- [ ] All proposed changes reviewed and merged (or explicitly rejected with rationale)
