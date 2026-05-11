# AI Lyric Assistant

A full-stack AI-powered music lyrics assistant for the Suno platform. Users describe the song they want and the AI generates a complete, ready-to-use Suno package: song title, lyrics, keyword styles, and a style paragraph description.

## Architecture

### Monorepo Structure (pnpm workspaces)

```
artifacts/
  api-server/       — Express 5 API server (port 8080)
  lyric-assistant/  — React + Vite frontend (port 22361)
lib/
  api-spec/         — OpenAPI spec + Orval codegen config
  api-client-react/ — Generated React Query hooks (from Orval)
  api-zod/          — Generated Zod validators (from Orval)
  db/               — Drizzle ORM schema + database client
  integrations-openai-ai-server/ — OpenAI client wrapper
```

### Tech Stack

- **Backend**: Express 5, Node.js, TypeScript
- **Frontend**: React 19, Vite, TailwindCSS, shadcn/ui
- **Auth**: Clerk (Replit-managed, white-label)
- **Database**: PostgreSQL (Drizzle ORM)
- **AI**: OpenAI GPT-4o-mini via Replit AI Integrations
- **API Contract**: OpenAPI 3.1 + Orval codegen

## Authentication (Clerk)

Clerk auth is integrated with per-user data isolation:

- Unauthenticated visitors see a public landing page at `/`
- Sign-in at `/sign-in`, sign-up at `/sign-up` — fully branded Lyric Loom UI
- Signed-in users redirect from `/` to `/studio`
- All data (knowledge docs, conversations) is scoped to the authenticated user
- System knowledge docs (`isSystem = true`) are visible to all users
- Settings page at `/settings` for display name, email notifications, sign-out
- `requireAuth` middleware protects all chat, knowledge, and settings API routes

### Clerk Env Vars (auto-provisioned)

- `CLERK_SECRET_KEY` — Server-side secret
- `CLERK_PUBLISHABLE_KEY` — Publishable key (also used as `VITE_CLERK_PUBLISHABLE_KEY`)
- `VITE_CLERK_PUBLISHABLE_KEY` — Exposed to Vite frontend

### Clerk Proxy

The `/__clerk` path proxies Clerk requests through the API server via `clerkProxyMiddleware` in `artifacts/api-server/src/middlewares/clerkProxyMiddleware.ts`.

## Key Features

1. **Landing Page** (`/`) — Public page with Sign In/Sign Up CTAs for unauthenticated visitors
2. **Studio Session** (`/studio`) — Users describe songs, AI generates complete Suno packages split into 4 editable/copyable output boxes: Song Title, Lyrics, Keyword Styles, Style Description
3. **Knowledge Base** (`/knowledge`) — Upload and manage Suno knowledge documents (plain text/markdown) used as AI context (per-user)
4. **Music Terms** (`/terms`) — Browse and full-text search 5,386 pre-seeded music keyword/style terms with Tier and Element Type filters. Signed-in users can personally "verify" any unverified term using a toggle icon; verifications are per-user and private. Globally verified terms show a teal BadgeCheck icon.
5. **Settings** (`/settings`) — User preferences organized into five cards:
   - **Profile**: Account info from Clerk, display name
   - **Preferences**: Display name, email notifications
   - **Appearance**: Font Size (small/medium/large/x-large), Theme (light/dark/system), Color Accent (blue/purple/green/rose/orange), Compact Mode
   - **AI & Writing**: Default Tone, Default Genre, Response Length, Language/Dialect — applied as system prompt context in new Studio Sessions
   - **Studio Session Behavior**: Auto-save, Show Word Count, Line Numbering, Spellcheck — applied to the Studio Session editor
   - **Accessibility**: Reduce Motion, High Contrast, Dyslexia-Friendly Font (OpenDyslexic) — applied via CSS data-attributes on document root
   - **Keyboard Shortcuts**: `KeyboardShortcutsEditor` component lets users record custom key combos for 8 actions (studio.save/generate/undo/redo, lens.save/analyze/undo/redo); overrides persist as JSON in `user_settings.shortcut_overrides`; help window shows effective bindings with "(custom)" badge

## API Endpoints

- `GET /api/healthz` — Health check (public)
- `GET /api/terms?q=&tier=&elementType=&limit=&offset=` — Search/filter/list terms (annotates with `globallyVerified` and `userVerified` when authenticated; "Verified" filter includes user-verified terms)
- `POST /api/user-terms/:termId/verify` — Mark a term as personally verified (auth required)
- `DELETE /api/user-terms/:termId/verify` — Remove personal verification from a term (auth required)
- `POST /api/knowledge/import` — Upload knowledge document (multipart, auth required)
- `GET /api/knowledge` — List knowledge documents (auth required, scoped to user + system docs)
- `DELETE /api/knowledge/:id` — Delete a knowledge document (auth required)
- `PATCH /api/knowledge/:id/toggle` — Toggle knowledge document active state (auth required)
- `POST /api/chat` — Send message, receive AI-generated song output (auth required)
- `POST /api/overview/arc` — AI-assigned narrative roles for each section (auth required)
- `POST /api/overview/suggest-section` — AI-generated or template lines for a missing section type; accepts `{ sectionType, songId?, lyrics?, keywordStyles?, styleDescription? }`; returns `{ label, lines[] }`; falls back to template if AI unavailable (auth required)
- `POST /api/overview/explainer` — Generates a plain-English Lyric Explainer at three zoom levels (whole-song summary ≤80 words, per-section paragraph ≤60 words, per-line paraphrase ≤20 words) in a single AI pass and persists the payload on `saved_songs.explainer` + `saved_songs.explainer_generated_at`. Body: `{ songId, songTitle?, sections: [{ id, label, lines: [{ id, text }] }], model? }`. Returns `{ explainer, generatedAt }`. Quota-gated by `song_explainer` Feature/Counter (auth required).
- `POST /api/overview/explainer/section` — Regenerates only the requested section paragraph + every line paraphrase inside it; merges into the persisted explainer. Same body as above plus required `sectionId`. Whole-song summary is preserved unchanged (auth required).
- `GET /api/settings` — Get user settings (auth required, creates on first access)
- `PATCH /api/settings` — Update user settings (auth required)

## Database Schema

- `terms` — Music keywords/styles (id, keyword, definition, category, tier, element_type, sub_element, verified, characterized_by, dynamic_combo, source, notes, created_at). Composite unique index on (keyword, tier, element_type). GIN FTS, trigram, and B-tree indexes for fast search and filter.
- `knowledge_docs` — Suno knowledge documents (id, **user_id** nullable, title, filename, content, is_active, is_system, created_at)
- `conversations` — Chat conversations (id, **user_id** not null, title, created_at)
- `messages` — Chat messages (id, **user_id** not null, conversation_id, role, content, created_at)
- `user_settings` — Per-user preferences (id, **user_id** unique, display_name, email_notifications, font_size, theme, color_accent, compact_mode, default_tone, default_genre, response_length, language, auto_save, show_word_count, line_numbers, spellcheck, reduce_motion, high_contrast, dyslexia_font, **shortcut_overrides** (nullable JSON text), created_at, updated_at). Migration: `lib/db/drizzle/0012_shortcut_overrides.sql`.
- `user_verified_terms` — Per-user term verifications (id, **user_id** not null, **term_id** FK → terms.id, created_at). Unique constraint on (user_id, term_id).

## Environment Variables

- `DATABASE_URL` — PostgreSQL connection string
- `AI_INTEGRATIONS_OPENAI_BASE_URL` — OpenAI API base URL (Replit AI Integration)
- `AI_INTEGRATIONS_OPENAI_API_KEY` — OpenAI API key (Replit AI Integration)
- `CLERK_SECRET_KEY` — Clerk server-side secret key
- `CLERK_PUBLISHABLE_KEY` — Clerk publishable key
- `VITE_CLERK_PUBLISHABLE_KEY` — Clerk publishable key for Vite frontend
- `PORT` — Server/dev port (set by Replit)
- `BASE_PATH` — Vite base path (set by Replit)

## Client-Side Analysis Libraries

Pure TypeScript utilities inside `artifacts/lyric-assistant/src/lib/` — no API calls, computed via `useMemo`:

- **`flow-analyzer.ts`** — `lineSyllables(text)`, `analyzeFlow(parsed)`. Computes per-section syllable stats, detects rhythm outliers (>1.3 std dev). Used in Lyric Lens and RhymeSmith suggestion cards.
- **`singability-engine.ts`** — `analyzeSingability(parsed, rawLyrics): SingabilityReport`. Runs 9 checks (consonant clusters, rhythm variance, rhyme density, long/short lines, breath points, plosive clusters, section symmetry, sibilance). Scores 0–100. Displayed in `singability-panel.tsx` in the RhymeSmith right panel; floating score badge overlaid on the textarea. Clicking a line-level issue highlights that line in the editor.
- **`lyric-parser.ts`** — `parseLyrics(raw): ParsedLyrics`. Splits `[Section]`-delimited lyrics into typed sections and lines.
- **`rhyme-engine.ts`** — `RhymeSmithToolkit`. Phoneme dictionary, 6 rhyme categories, suitability scoring.
- **`song-overview.ts`** — `buildSongOverview(parsed, rawLyrics): SongOverview`. Computes narrative arc (algorithmic role inference), recurring motifs (frequency + section spread), rhyme scheme map (per-section ABAB patterns + density), and global stats (lines, words, syllables, estimated duration, singability score). Used exclusively by `/lyric-lens/overview`.
- **`suggest-section.ts`** — `getAllMissingSections(presentTypes, keywordStyles?)`, `determineMissingSection(...)`, `getInsertionPoint(lyrics, sectionType)`, `insertSectionIntoLyrics(...)`. Detects structural gaps (missing chorus, bridge, intro, etc.) and computes correct insertion positions. Priority order adapts for ambient/classical genres. Used by the Structure Gaps panel in Song Overview and the "Fill a gap" shortcut in Studio Session.
- **`explainer-fingerprints.ts`** — `songFingerprint(sections)`, `sectionFingerprint(section)` (djb2 hash). Identical implementations on the backend (`overview.ts`) so the client can detect when the saved-song explainer is stale (lyrics or section structure changed) without round-tripping. The Lyric Explainer panel uses these to mark the whole-song summary or individual section paragraphs as stale; the Lens flags per-line paraphrases stale by comparing the stored quote against the current line text.

## Lyric Explainer (plain English)

The **Lyric Explainer** turns lyrics into plain English at three zoom levels and persists the result alongside the saved song so it does not need to be regenerated on every page load.

- **Storage**: `saved_songs.explainer` (jsonb) holds `{ songSummary, songFingerprint, sections: { [sectionId]: { text, fingerprint } }, lines: { [lineId]: { paraphrase, quote } }, modelUsed }`. `saved_songs.explainer_generated_at` records the latest update time.
- **Generation**: `POST /api/overview/explainer` produces all three zoom levels in a single AI pass (Moonshot kimi-k2-5, temp 0.4, system prompt enforces present-tense, no verbatim quoting, ≤80/60/20 word limits). `POST /api/overview/explainer/section` regenerates one section + its line paraphrases. The merge step prunes deleted sections/lines and refreshes fingerprints.
- **Stale detection**: a section is stale when its current djb2 fingerprint diverges from the stored one; a line is stale when the stored `quote` no longer matches the live line text; the whole-song summary is stale when section count/labels change.
- **UI surfaces**:
  - `LyricExplainerPanel` on `/lyric-lens/overview` (below the Narrative Arc) — empty state with a single "Generate explainer" CTA, then renders the whole-song summary and a collapsible accordion for every section, with per-section "Refresh this section" + global "Regenerate" controls and amber stale banners.
  - "In Plain English" row in the Lyric Lens Deconstructor (above Literal Meaning) — reads `explainer.lines[lineId].paraphrase` from the saved song record (library mode only, since paste mode has no saved song to attach the payload to). Inline Refresh re-uses the per-section endpoint.
- **Quota**: gated by the `song_explainer` Feature + CounterType in `lib/shared-config/src/billing.ts` (free 10 / creator 500 / pro 5000 per period).

## Search Pipeline (Stage 6 — Query Router)

`POST /api/search` — full 4-layer search pipeline with merge/re-rank, telemetry, and more-like-this (MLT) mode.

- **Classifier** (`src/search/classify.ts`) — maps a normalised query to a `SearchPlan` with flags `{useStructured, useFts, useTags, useVector}` and a `boostLayer`. Keyword pattern matching with tag-extraction via `extractTagsFromQuery`.
- **Layers** (`src/search/layers/`) — run in parallel, each returns `ScoredRow[]`:
  - `structured.ts` — SQL ORDER BY score combining starred, recent, title, FTS, style columns
  - `fts.ts` — GIN FTS using `ts_rank` on the `fts_vector` column
  - `tag.ts` — keyword-style ILIKE match with deduplication
  - `vector.ts` — `pgvector` cosine distance on `lyric_embedding` / `style_embedding` (degrades gracefully when unavailable)
- **Merge/Re-rank** (`src/search/merge.ts`) — `merge(structured, fts, tag, vector, plan)` combines results, applies per-layer weights from plan, and returns `ScoredRow[]` sorted by final score.
- **MLT mode** — `seedSongId` triggers a two-step query: ownership check (`SELECT id`) first so cross-user seeds safely return 404; embedding fetch only attempted when pgvector is available.
- **Click endpoint** — `POST /api/search/click` increments click counters in `search_result_clicks`.
- **Telemetry** — every search logs to `search_event` table via `logSearchEvent` (swallows errors, never causes 500).
- `fetchSongSummaries()` helper (`search.ts`) uses raw `pool.query` with explicit safe columns (no vector/hash columns) to avoid schema drift in older DBs.
- **Tests**: 13 classify unit tests (`classify.test.ts`), 8 cross-user isolation integration tests (`search.integration.test.ts`).

## Codegen

Run `pnpm --filter @workspace/api-spec run codegen` to regenerate API client and Zod validators from the OpenAPI spec.

## Validation Tiers

Three tiers of validation are wired up — choose based on your workflow:

### Tier 1 — Quick (auto-fix, no blocking)

```
pnpm validate:quick
```

Runs Prettier auto-format and ESLint `--fix` in sequence. Safe to run at any time — only rewrites files, never blocks.
Also available separately: `pnpm run format` (Prettier write) · `pnpm run lint:fix` (ESLint fix)

### Tier 2 — Pre-commit (fast gate)

```
pnpm validate:commit
```

Checks formatting (Prettier) and runs TypeScript type-check. This is also wired as a **git pre-commit hook** — it runs automatically on every commit via `simple-git-hooks` + `lint-staged` (staged files are auto-formatted by `lint-staged` first, then `validate:commit` runs the full check).

### Tier 3 — CI (scoped or full suite)

Use the decision table below to pick the right command for your task commit:

| What changed                                                                         | Command                     |
| ------------------------------------------------------------------------------------ | --------------------------- |
| Only files in `artifacts/api-server/` or `lib/`                                      | `pnpm validate:ci:api`      |
| Only files in `artifacts/lyric-assistant/`                                           | `pnpm validate:ci:frontend` |
| Files in both artifacts, but **not** `package.json`, lockfile, or `vite.config*`     | `pnpm validate:ci:no-build` |
| `package.json`, `pnpm-lock.yaml`, any `vite.config*`, `.github/`, or `lib/api-spec/` | `pnpm validate:ci`          |
| Unsure                                                                               | `pnpm validate:ci`          |

**Scoped variants** (`validate:ci:api`, `validate:ci:frontend`, `validate:ci:no-build`) all run the full `check:api-patch`, `format:check`, `lint`, and `typecheck` gates — they only differ in test scope and both skip `build` and `audit`.

**`validate:ci`** — the full suite — is unchanged and remains the default when in doubt:

```
format:check → lint (--max-warnings 0) → typecheck → test → build → audit
```

### All 6 individual gates

```
pnpm run typecheck    # TypeScript across all packages
pnpm run format:check # Prettier
pnpm run lint         # ESLint --max-warnings 0
pnpm run test         # Vitest (43 tests: parseAiResponse, mapExcelColumns)
pnpm run build        # Production build (api-server + lyric-assistant)
pnpm run audit        # pnpm audit --audit-level=high (4 moderate vulns only)
```

## Request Validation

All routes use shared middleware from `artifacts/api-server/src/middleware/validate.ts`:

- `validateBody(schema)` — validates JSON body with Zod
- `validateQuery(schema)` — validates query params with Zod
- `validateParams(schema)` — validates URL params with Zod
- `validateFile(opts)` — validates uploaded file extension and size

### Upload Constraints

- `POST /api/knowledge/import` — `.txt`, `.md`, or `.text` only, max 5 MB

## AI Response Parsing

`artifacts/api-server/src/lib/parse-ai-response.ts` — strictly validates the AI JSON output against an exact 4-field schema (`songTitle`, `lyrics`, `keywordStyles`, `styleDescription`). Throws `AiParseError` for missing/empty fields or non-JSON responses.

## Excel Column Mapping

`artifacts/api-server/src/lib/map-excel-columns.ts` — normalizes Excel column aliases (keyword/Keyword/KEYWORD/term/name) to canonical DB field names. Skips rows with missing keyword or definition.

## Full-Text Search & Indexes (terms table)

The `terms` table has multiple indexes (applied via migrations.ts idempotent SQL):

- **GIN FTS index** on `to_tsvector('english', keyword || ' ' || coalesce(definition,''))` — powers `?q=` full-text search using `to_tsquery` + `ts_rank`
- **Trigram index** on `keyword` using `gin_trgm_ops` — fast LIKE search fallback
- **B-tree indexes** on `tier` and `element_type` — powers `?tier=` and `?elementType=` filter params
- `pg_trgm` extension required (enabled in migrations)

## Tiered Pricing & Stripe Subscriptions

Three-tier subscription model: **Free** (10 lyric gens/mo), **Creator $9/mo** ($90/yr), **Pro $24/mo** ($240/yr). Studio tier deferred. BYOK users get a $4/mo discount when they bring their own AI key.

### Architecture

- `lib/shared-config/src/billing.ts` — `TIER_CONFIG` (single source of truth for limits, features, allowed models, prices), `ADD_ON_PACKS` (top-up credit packs), `currentPeriodKey()`, `QuotaErrorBody` type. Each feature has an explicit `{ allowed, counter, weight }` gate. Free tier sets `allowed: false` on Pro-only features (`evolve_deep_pass`, `cover_art`, etc).

## Cover Art Studio

- Frontend: `artifacts/lyric-assistant/src/pages/cover-art.tsx` (Generate / Edit / Library tabs), `src/lib/cover-art-api.ts` (hand-rolled client — not codegen).
- Backend: `artifacts/api-server/src/routes/cover-art.ts` (models / assets / generate / lyric-prompt / branch attach), `routes/storage.ts` (presigned upload + auth-and-ownership-gated GET), `lib/poe-image.ts` (Poe OpenAI-compat client wrapper), `lib/cover-art-models.ts` (model registry: FLUX, Imagen, GPT-Image, DALL·E, SD/SDXL, Playground, Kling, with tier + cost).
- DB: `lib/db/src/schema/cover_art.ts` — `cover_art_assets` (user-owned with soft-delete) and `branch_covers` (per-branch attachment, branchId PK).
- Quota: `cover_art` feature gate on `/generate` (planGate consumes; refundQuotaIfConsumed on every failure path including model-not-allowed, provider error, storage failure, and DB insert failure).
- Object storage: requires `DEFAULT_OBJECT_STORAGE_BUCKET_ID` and `PRIVATE_OBJECT_DIR`. `/api/storage/objects/*` is gated by both auth AND ownership (only the user who owns the asset row can read its bytes).
- `lib/db/src/schema/billing.ts` — `subscriptions` (per-user, unique), `usage_counters` (user/period/counter unique), `add_on_credits` (unique on `stripe_checkout_session_id`), `byok_keys`, `billing_events` (unique on `stripe_event_id`).
- `artifacts/api-server/src/lib/billing-service.ts` — `resolvePlan(userId)`, `checkAndConsume(...)`. **The whole counter+credit accounting runs in a single `db.transaction` with row-level `FOR UPDATE` locks** — concurrent requests cannot overshoot quota or double-spend add-on credits. Overage is capped at the request weight (`Math.min(weight, max(0, used+weight-limit))`); add-ons are decremented by exactly the overage portion, never the full weight.
- `artifacts/api-server/src/middleware/planGate.ts` — Express middleware. `feature` accepts a function so routes can pick a different feature based on body (e.g. `/evolve` gates `evolve_deep_pass` when `deepPass=true`). Returns HTTP 402 + `QuotaErrorBody` when blocked. **Always placed AFTER `validateBody`** so invalid payloads don't consume quota.
- `artifacts/api-server/src/routes/billing.ts` — `GET /billing/plans` (public), `GET /billing/me` (snapshot), `POST /billing/checkout` (subscription Stripe Checkout), `POST /billing/portal`, `POST /billing/addon-checkout`, `POST /billing/webhook`. Webhook does signature verification + raw-body, idempotency via SELECT pre-check on `billing_events.stripeEventId` then INSERT-after-success so transient failures let Stripe retry.
- `artifacts/api-server/src/lib/stripe-client.ts` — Lazy Stripe SDK v22 client (Stripe SDK moved `current_period_start/end` from Subscription to `subscription.items[0]`).
- `artifacts/lyric-assistant/src/pages/pricing.tsx` — Public pricing page with annual/monthly toggle (default annual, "Save 17%"), three tier cards.
- `artifacts/lyric-assistant/src/contexts/PaywallContext.tsx` + `paywall-registrar.tsx` — Bridges `customFetch` → module-level `triggerPaywall(error)` → React modal.
- `artifacts/lyric-assistant/src/components/upgrade-required-modal.tsx` — Shows feature_locked / quota_exceeded / model_not_allowed errors with CTA to /pricing or Customer Portal.
- `artifacts/lyric-assistant/src/components/billing-tab.tsx` — Settings tab showing plan, usage progress bars, add-on packs, Manage Billing portal link.
- `lib/api-client-react/src/custom-fetch.ts` — Detects 402 responses and invokes `setQuotaErrorHandler` (set by `PaywallRegistrar`).

### BYOK lifecycle

- `artifacts/api-server/src/lib/byok-crypto.ts` — AES-256-GCM encryption (key derived from `BYOK_ENCRYPTION_KEY` or fallback hash of `CLERK_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET`), `validateByokKey` makes a tiny live request to OpenAI/Anthropic/Moonshot to confirm the key works, `hintFromKey` produces the 4-char prefix/suffix shown in the UI.
- `POST /billing/byok` validates → encrypts → upserts → calls `applyByokDiscount`. `DELETE /billing/byok/:provider` removes a key and re-runs discount logic.
- `applyByokDiscount` flips `subscriptions.byokDiscount` based on whether ≥1 validated key exists, and on a Stripe-managed sub it attaches `STRIPE_COUPON_BYOK_CREATOR` / `STRIPE_COUPON_BYOK_PRO` (or removes the discount when keys go to 0).
- BillingTab shows a BYOK card with provider dropdown, password input, validated/unvalidated badge, and trash button per saved key.

### Knowledge Base storage metering

- `lib/shared-config/src/billing.ts` `knowledge_upload` feature now points at the `kb_storage_mb` counter (was a boolean-only gate).
- `routes/knowledge.ts` `/knowledge/import` calls `checkAndConsume({ feature: 'knowledge_upload', weightOverride: ceil(file.size / 1MB) })` AFTER `planGate` runs the boolean tier check, so MB-based quota exhaustion now produces a structured 402 with `counter: 'kb_storage_mb'` and the BillingTab progress bar reflects real usage.

### Webhook coverage

- `checkout.session.completed` — primary path for both subscription and add-on payment sessions.
- `payment_intent.succeeded` — backstop for one-time add-on credits when the checkout-session event doesn't fire (e.g. async payment methods); idempotent via `stripeCheckoutSessionId='pi_<intent_id>'` unique constraint.
- `customer.subscription.{created,updated,deleted}` — keeps the `subscriptions` row in sync.
- `invoice.paid` / `invoice.payment_failed` — flip `status` between `active` and `past_due`.
- All cases: idempotency via SELECT pre-check on `billing_events.stripeEventId` then INSERT-after-success so transient failures let Stripe retry.

### Migration backfill

The billing migration block also runs an idempotent INSERT … SELECT that creates a synthetic `tier='free'` subscription row for every distinct `user_id` already present in `user_settings`, `knowledge_docs`, or `saved_songs` so `/billing/me` works on the first request after sign-in without depending on lazy `ensureSubscriptionRow`.

### Routing Order Bug (Fixed)

`billingRouter` MUST be mounted in `routes/index.ts` BEFORE any router that calls `router.use(requireAuth)` (chat, songs, settings, etc.). Express runs sub-router middlewares for any unmatched path that reaches them, so a router-level `requireAuth` was 401-ing the public `/billing/plans` endpoint until the order was fixed.

### Stripe Env Vars

- `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PRICE_CREATOR_MONTHLY`, `STRIPE_PRICE_CREATOR_YEARLY`
- `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_YEARLY`
- Add-on packs: `STRIPE_PRICE_ADDON_LYRIC_GEN_50`, `STRIPE_PRICE_ADDON_DEEP_PASS_25`, etc.

## Seeded Data

**5,386 music terms** seeded from Excel file (`artifacts/api-server/scripts/generate-seed-sql.mjs`) — distributed T1=1647, T2=1105, T3=2628, T4=6.

**7 Suno knowledge documents** pre-seeded in the database (system docs, `isSystem = true`) covering:

- Suno Prompting Guide
- Suno Lyrics Best Practices
- Suno Genre Guide
- Suno Style Tags Reference
- Suno Advanced Techniques
- Suno Keyword Styles Examples
- (Additional document)
