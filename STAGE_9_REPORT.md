# Stage 9 Report — Calibration (Telemetry-Driven)

**Task:** #478
**Date:** 2026-05-07
**Status:** Infrastructure complete; weight calibration pending two-week data gate

---

## Overview

Stage 9 replaces the guessed starting weights in `artifacts/api-server/src/search/merge.ts`
with values derived from real search telemetry. The deliverables for this stage are:

| Deliverable                                   | Status                                  |
| --------------------------------------------- | --------------------------------------- |
| Analysis script (`analyze_search_quality.ts`) | ✅ Complete                             |
| `ab_bucket` column in `search_event`          | ✅ Added via migration                  |
| `ab_bucket` support in `logSearchEvent()`     | ✅ Added                                |
| Two-week traffic gate satisfied               | ⏳ Pending — Stage 6 was just shipped   |
| Raw analysis output                           | ⏳ Pending — run script after data gate |
| Weight adjustment PR(s) with before/after MRR | ⏳ Pending — requires analysis output   |

---

## Two-Week Data Gate

The analysis script enforces a minimum 14-day data span before running. This gate
exists because weight calibration on sparse data produces misleading results. Stage 6
(search routing and telemetry) was shipped as part of this search feature series; at
least two weeks of production traffic must accumulate before the script is executed.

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

---

## Pending: Raw Analysis Output

_Paste the verbatim script output here after running against ≥ 14 days of
production data._

```
(pending — run after two-week gate is satisfied)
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

| Change         | Mode | Control MRR | Treatment MRR | Δ MRR | Decision |
| -------------- | ---- | ----------- | ------------- | ----- | -------- |
| (pending data) |      | —           | —             | —     | —        |

---

## Process Checklist

- [ ] Wait until ≥ 14 days of Stage-6 search telemetry exists in production
- [ ] Run `analyze_search_quality.ts` against production DB
- [ ] Review output with product; flag metrics outside target ranges
- [ ] For each proposed change:
  - [ ] Create branch; modify constant in `merge.ts`
  - [ ] Set `abBucket` in the relevant `logSearchEvent()` call
  - [ ] Deploy to subset of traffic; wait ≥ 7 days
  - [ ] Re-run script; compare per-bucket MRR and zero-click rate
  - [ ] Merge only if treatment MRR ≥ control MRR and zero-click rate does not increase
  - [ ] Update this report with raw output, rationale, before/after numbers
- [ ] All proposed changes reviewed and merged (or explicitly rejected with rationale)
