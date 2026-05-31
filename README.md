# Lyric Loom — Complete Application Reference

## Product Overview

**Lyric Loom** is a full-stack, AI-powered songwriting platform built for musicians, lyricists, and producers. It provides an end-to-end creative workspace: from initial inspiration through multi-turn AI conversation, to structured lyric analysis, cover art generation, and a fully organized song library with version control.

The platform integrates more than twenty AI models across multiple providers (OpenAI, Anthropic, Google, Moonshot, Poe), supports three subscription tiers with Stripe billing, and includes a Bring Your Own Key (BYOK) system so users can connect their own API credentials. Every user-facing feature is quota-gated, metered, and enforced transactionally in the database.

---

## Architecture

### Monorepo Structure (pnpm workspaces)

```
artifacts/
  api-server/         — Express 5 API server (Node.js, TypeScript, port 8080)
  lyric-assistant/    — React 19 + Vite frontend (TailwindCSS, shadcn/ui)
  mockup-sandbox/     — Vite component preview server (design tooling only)
  model-probe/        — Standalone AI provider health-check runner
lib/
  api-spec/           — OpenAPI 3.1 spec + Orval codegen config
  api-client-react/   — Generated React Query hooks (from Orval)
  api-zod/            — Generated Zod validators (from Orval)
  db/                 — Drizzle ORM schema, migrations, and database client
  shared-config/      — Billing tiers, feature gates, and quota limits (shared source of truth)
  rhyme-data/         — Phoneme dictionary and rhyme engine data
  syllables/          — Syllable counting utility library
scripts/              — Build scripts, seed generators, validation checks
```

### Tech Stack

| Layer | Technology |
|---|---|
| Backend | Express 5, Node.js 20, TypeScript |
| Frontend | React 19, Vite, TailwindCSS, shadcn/ui, Radix UI |
| Routing (frontend) | Wouter |
| Auth | Clerk (JWT-based, Replit-managed, white-label branded) |
| Database | PostgreSQL with Drizzle ORM |
| Vector search | pgvector (1536-dimensional embeddings) |
| Full-text search | PostgreSQL GIN indexes + `pg_trgm` |
| AI (LLMs) | OpenAI, Anthropic (via Poe), Google Gemini (via Poe), Moonshot |
| AI (embeddings) | OpenAI `text-embedding-3-small` |
| AI (images) | FLUX, DALL-E 3, Google Imagen, Stable Diffusion, GPT-Image |
| Billing | Stripe (subscriptions, one-time add-ons, webhooks) |
| API contract | OpenAPI 3.1 + Orval codegen (React Query hooks + Zod validators) |
| Object storage | Replit Object Storage (private bucket, ownership-gated access) |

---

## Frontend Pages & Routes

The React app is a single-page application using Wouter for client-side routing. All routes below `/studio` and deeper require authentication; unauthenticated visitors are shown the landing page.

| URL | Page | Description |
|---|---|---|
| `/` | Landing | Marketing page with Sign In / Sign Up CTAs. Authenticated users are immediately redirected to `/studio`. |
| `/studio` | Studio | The primary AI songwriting interface. Multi-turn chat, model selection, real-time streaming output, and the lyric editor. |
| `/workspace` | Song Library | Full song management: hierarchical folders, smart folders, starred songs, recents, and the trash. |
| `/lyric-lens` | Lyric Lens | Top-level analysis hub. Deconstructor, cohesion meter, and singability gauge. |
| `/lyric-lens/rhymesmith` | RhymeSmith | Phoneme-aware rhyme discovery. Six rhyme categories, singability scoring. |
| `/lyric-lens/variant-forge` | Variant Forge | Generates multiple stylistic rewrites of a selected lyric line. |
| `/lyric-lens/style-discovery` | Style Discovery | Analyzes lyrics to extract genre/style keywords and mood profiles. |
| `/lyric-lens/lyric-coach` | Lyric Coach | Structured AI feedback on song structure, line flow, and rewrite suggestions. |
| `/lyric-lens/overview` | Song Overview | Narrative arc, recurring motifs, rhyme scheme map, structure gaps, and the Lyric Explainer. |
| `/song-lineage/:songId` | Song Lineage | Interactive D3 tree visualizing the branch and version history of a song. |
| `/cover-art` | Cover Art Studio | AI image generation (Generate, Edit, Library tabs) for song and album artwork. |
| `/settings` | Settings | Profile, appearance, AI preferences, keyboard shortcuts, and billing management. |
| `/pricing` | Pricing | Public-facing plan comparison with monthly/annual toggle and Stripe checkout. |
| `/knowledge` | Knowledge Base | Repository of system and user-uploaded documents used as AI creative context. |
| `/admin` | Admin Dashboard | Admin-only health monitors, cost dashboards, and search evaluation tools. |

---

## Feature Details

### Studio (AI Chat Interface)

The Studio is the creative heart of Lyric Loom. Users describe a song idea in natural language and the AI returns a complete songwriting package:

- **Song Title** — a generated title fitting the concept
- **Lyrics** — full multi-section lyrics with `[Verse]`, `[Chorus]`, `[Bridge]`, etc. tags
- **Keyword Styles** — a comma-separated list of Suno-compatible genre/style terms
- **Style Description** — a rich paragraph describing the musical style and mood

All four outputs appear in separate editable, copyable panels. Conversations are multi-turn so users can ask for revisions, change moods, request specific sections, or try a completely different direction. The model selector lets users switch between any AI model their plan permits. Streaming responses render token by token in real time.

Additional Studio capabilities:

- **Autosave** — the editor state is continuously saved to `studio_autosave` so work is never lost between sessions
- **Version history panel** — sidebar shows previous autosave snapshots
- **Line-numbered textarea** — with real-time syllable counting per line
- **Emoji/symbol picker** — quick insertion of section tags
- **Fill a gap shortcut** — detects missing structural sections and offers to fill them via the overview engine
- **Debug terms panel** — shows which keyword styles are recognized by the terms database

### Lyric Lens (Analysis Suite)

A dedicated analysis workspace for studying and improving existing lyrics. Users paste or load lyrics from their library, then run any combination of the five tools:

#### Deconstructor
Breaks down a selected line into:
- Literal meaning
- Subtext and implied meaning
- Literary devices (metaphor, alliteration, assonance, etc.)
- "In Plain English" paraphrase (from the Lyric Explainer)

#### Singability Analyzer
Runs nine client-side checks against the lyrics:
1. Consonant cluster density
2. Rhythm variance between lines
3. Rhyme density per section
4. Long/short line balance
5. Natural breath point placement
6. Plosive consonant clustering
7. Section-to-section symmetry
8. Sibilance (S/SH density)
9. Overall phrase length distribution

Outputs a 0–100 score displayed via a circular gauge. Clicking a flagged issue highlights the relevant line in the editor.

#### RhymeSmith
Phoneme-aware rhyme discovery powered by a built-in phoneme dictionary:
- **Perfect rhymes** — identical final phoneme sequences
- **Near rhymes** — similar but not identical endings
- **Assonance** — matching vowel sounds only
- **Consonance** — matching consonant patterns
- **Eye rhymes** — look alike but sound different
- **Family rhymes** — same phoneme family, broader match

Results include a suitability score, phoneme breakdown, and syllable count. The singability panel is visible alongside for real-time feedback.

#### Variant Forge
Selects a line and generates multiple rewrites in different stylistic registers (e.g., more poetic, more direct, darker, lighter, more rhythmic). Each variant is shown with a diff highlighting what changed. Users can accept a variant directly back into their lyrics.

#### Lyric Coach
Provides structured feedback on the full song:
- Section-by-section analysis
- Weak line identification
- Specific rewrite suggestions with reasoning
- Overall structure critique

#### Style Discovery
Analyzes the lyrics to produce a style profile: detected genres, mood keywords, tempo feel, and a list of Suno-compatible keyword styles that match the content. Useful for users who have written lyrics and now need to generate matching style tags.

#### Song Overview
Computes a comprehensive summary of the entire song:

- **Narrative arc** — assigns each section a narrative role (Setup, Rising Action, Climax, Resolution, etc.)
- **Recurring motifs** — words and phrases appearing across multiple sections, ranked by frequency and spread
- **Rhyme scheme map** — per-section ABAB/AABB/etc. pattern detection with rhyme density
- **Global stats** — total lines, words, syllables, estimated song duration, overall singability score
- **Structure gaps panel** — detects missing standard sections (missing bridge, no intro, etc.) and offers one-click insertion
- **Lyric Explainer** — generates a plain-English translation at three zoom levels:
  - Whole-song summary (≤80 words)
  - Per-section paragraph (≤60 words)
  - Per-line paraphrase (≤20 words, stored alongside each line)

The Explainer is generated in a single AI pass and persisted with the saved song so it does not need to be regenerated on every load. Stale detection uses a djb2 fingerprint: if the lyrics change, the affected sections are automatically flagged.

### Song Library (Workspace)

A full document management system for songs:

- **Folders** — hierarchical user-created folders with drag-and-drop organization
- **Smart Folders** — saved searches that dynamically populate based on filter criteria (genre, tag, date range, etc.)
- **Filter chips** — quick filters for Starred, Recent, Ideas, and Trash views
- **Song cards** — show title, excerpt, keyword styles, last modified date, and quick actions
- **Bulk operations** — select multiple songs to move, export, or delete
- **Import** — drag-and-drop import of `.txt`/`.md` lyric files
- **ZIP export** — exports an entire folder or library as a ZIP archive
- **Trash system** — deleted songs go to Trash with 30-day retention before permanent deletion; restore at any time

### Song Lineage (Version Control)

Every song can have multiple branches. Each branch holds a linear sequence of snapshots:

- **Branches** — parallel development tracks (e.g., "Original", "Country Version", "Acoustic Edit")
- **Snapshots** — timestamped saves within a branch, automatically created when a song is saved in the Studio
- **Lineage view** — a D3-rendered interactive tree showing all branches and snapshots, with the ability to restore any historical state

### Cover Art Studio

An AI image generation workspace with three tabs:

**Generate tab**
- Write a prompt or use the "Lyric Prompt" tool to auto-generate a prompt from the song's lyrics and style
- Choose from multiple image generation models: FLUX.1 Schnell, FLUX.1 Dev, FLUX.1 Pro, Google Imagen 4, DALL-E 3, Stable Diffusion 3.5, GPT-Image, Playground, Kling
- Select aspect ratio (square, portrait, landscape, widescreen)
- Generated images are saved to the user's asset library

**Edit tab**
- Apply filters (Noir, Vivid, Warm, Cool, etc.)
- Crop and reframe using an interactive overlay
- Swap backgrounds using AI inpainting
- Adjust aspect ratio for different platform targets

**Library tab**
- Gallery of all generated and uploaded assets
- Organized by folder (one per song branch)
- Attach a cover image to a specific song branch

All cover art assets are stored in private object storage and served through an ownership-gated API endpoint — only the user who generated an image can retrieve it.

### Knowledge Base

Users and system administrators can upload documents that are injected into the AI's context window during lyric generation:

- Supported formats: `.txt`, `.md` (max 5 MB)
- Documents can be toggled active/inactive per-user
- System documents (visible to all users) cover Suno prompting, lyrics best practices, genre guides, style tags, and advanced techniques
- 7 system knowledge documents are pre-seeded in the database

### Music Terms Database

A searchable reference of **5,386 music keywords and style terms**, seeded from a curated Excel dataset:

- **Full-text search** — GIN FTS index on keyword + definition
- **Trigram search** — fast fuzzy LIKE fallback
- **Filters** — by Tier (T1–T4) and Element Type (genre, mood, instrument, tempo, etc.)
- **Verification** — users can personally verify terms; globally verified terms show a teal badge
- Term distribution: T1=1,647 / T2=1,105 / T3=2,628 / T4=6

### Settings

Seven configuration sections:

| Section | Controls |
|---|---|
| Profile | Clerk account info, display name |
| Preferences | Display name, email notifications |
| Appearance | Font size, theme (light/dark/system), color accent (blue/purple/green/rose/orange), compact mode |
| AI & Writing | Default tone, default genre, response length, language/dialect |
| Studio Behavior | Auto-save, word count display, line numbering, spellcheck |
| Accessibility | Reduce motion, high contrast, dyslexia-friendly font (OpenDyslexic) |
| Keyboard Shortcuts | Custom key binding editor for 8 actions (studio.save/generate/undo/redo, lens.save/analyze/undo/redo) |

### Admin Dashboard

Restricted to users with the admin Clerk role:

- **Cost dashboard** — per-model and per-route AI spend tracking
- **Scheduler health** — status of each background worker's last run
- **Search evaluation** — A/B comparison of search result quality
- **Indexer status** — queue depth and last processed batch for the tag indexer

---

## AI Models & Integrations

### Language Models

| Model | Provider | Tier Availability |
|---|---|---|
| GPT-4o | OpenAI | Pro |
| GPT-4o mini | OpenAI | Creator+ |
| GPT-4.1 | OpenAI | Pro |
| GPT-4.1 mini | OpenAI | Creator+ |
| GPT-4.1 nano | OpenAI | Free+ |
| o3 | OpenAI | Pro |
| o3-mini | OpenAI | Creator+ |
| o4-mini | OpenAI | Creator+ |
| kimi-k2.5 | Moonshot | Creator+ |
| Claude Opus 4.x | Anthropic (via Poe) | Pro |
| Claude Haiku 4.x | Anthropic (via Poe) | Creator+ |
| GPT-5.x series | OpenAI (via Poe) | Pro |
| Gemini 3.x | Google (via Poe) | Creator+ |
| Kimi K2.5 | Moonshot (via Poe) | Creator+ |

### Embedding Model

- `text-embedding-3-small` (1536-dimensional) — used for semantic search, style profiling, and more-like-this recommendations

### Image Generation Models

| Model | Provider | Notes |
|---|---|---|
| FLUX.1 Schnell | Black Forest Labs (via Poe) | Fast, free tier |
| FLUX.1 Dev | Black Forest Labs (via Poe) | Higher quality |
| FLUX.1 Pro | Black Forest Labs (via Poe) | Pro tier |
| Google Imagen 4 | Google (via Poe) | Pro tier |
| DALL-E 3 | OpenAI | Creator+ |
| GPT-Image | OpenAI | Pro tier |
| Stable Diffusion 3.5 | Stability AI (via Poe) | Creator+ |
| Playground | Playground AI (via Poe) | Creator+ |
| Kling | Kuaishou (via Poe) | Pro tier |

### Model Probe

A scheduled health-check pings all configured AI endpoints every 7 days with a `PONG` prompt and records latency and availability. Results are stored and surfaced in the admin dashboard. The probe runs 20 models in a single pass.

---

## Authentication

Authentication is managed by **Clerk** with a white-label Lyric Loom branded interface:

- **Sign in / Sign up** at `/sign-in` and `/sign-up` — fully branded, no Clerk branding visible
- **JWT validation** — every protected API endpoint verifies the Clerk JWT via `requireAuth` middleware
- **Per-user data isolation** — all songs, folders, settings, and keys are scoped to `userId`
- **Admin role** — users with `admin` in their Clerk public metadata can access `/admin` routes and the admin dashboard
- **Clerk proxy** — `/__clerk/*` requests are proxied through the Express server via `clerkProxyMiddleware`
- **Auto-provisioning** — user settings and a free-tier subscription row are created automatically on first sign-in

### Clerk Environment Variables

- `CLERK_SECRET_KEY` — server-side secret
- `CLERK_PUBLISHABLE_KEY` — used by both server and frontend
- `VITE_CLERK_PUBLISHABLE_KEY` — exposed to Vite for the React client

---

## Billing & Subscription Tiers

Billing is powered by Stripe. Three tiers are available, each with monthly and annual pricing (annual saves ~17%).

### Tier Comparison

| Feature | Free | Creator ($9/mo) | Pro ($24/mo) |
|---|---|---|---|
| Lyric generations / month | 10 | 200 | 1,000 |
| AI models | Nano/basic only | Mid-tier (GPT-4.1 mini, Haiku) | All models (GPT-4o, Opus) |
| Song library storage | Limited | Expanded | Unlimited |
| Lyric Lens tools | Basic | Full suite | Full suite |
| Cover art generation | ✗ | ✓ | ✓ |
| Version history / branches | ✗ | ✓ | ✓ |
| Song Explainer | 10/period | 500/period | 5,000/period |
| Knowledge Base uploads | Read-only | ✓ (MB-metered) | ✓ (MB-metered) |
| Deep Analysis pass | ✗ | ✗ | ✓ |
| Priority support | ✗ | ✗ | ✓ |

### Add-On Packs

One-time credit packs purchasable via Stripe Checkout:
- Lyric Generation top-up (50 credits)
- Deep Analysis Pass top-up (25 credits)
- Additional add-on packs configurable via Stripe Price IDs

### BYOK (Bring Your Own Key)

Users can connect their own API keys for OpenAI, Anthropic, or Moonshot:

- Keys are validated live against the provider before storage
- Keys are stored encrypted with AES-256-GCM (key derived from `BYOK_ENCRYPTION_KEY`)
- Valid BYOK users receive a $3–$8/month discount applied automatically via Stripe coupon
- BYOK users bypass platform quota and route calls through their own key
- A daily revalidation job confirms keys are still active; broken keys are flagged in the UI

### Quota Enforcement

All quota checks run inside a PostgreSQL transaction with `SELECT ... FOR UPDATE` row locks:
- Concurrent requests cannot overshoot quota or double-spend add-on credits
- Overage is calculated precisely: only the portion that exceeds the limit is drawn from add-on credits
- Failed operations refund consumed quota — every route that consumes quota has a `refundQuotaIfConsumed` path for errors

### Stripe Webhook Events

| Event | Action |
|---|---|
| `checkout.session.completed` | Provision subscription or add-on credits |
| `payment_intent.succeeded` | Backstop credit provisioning for async payment methods |
| `customer.subscription.created/updated/deleted` | Sync subscription row |
| `invoice.paid` / `invoice.payment_failed` | Flip status between `active` and `past_due` |

All webhook processing is idempotent via a `billing_events.stripe_event_id` unique constraint — Stripe can safely retry any event.

---

## Database Schema

All tables are managed via Drizzle ORM. Migrations are applied on server startup via `applyCustomMigrations()`.

### Core Tables

| Table | Purpose |
|---|---|
| `saved_songs` | Lyrics, title, metadata, keyword styles, style description, 1536-d lyric and style embeddings, FTS vector, Lyric Explainer JSON, star/trash flags |
| `song_branches` | Named development branches for a song (e.g., "Original", "Country Version") |
| `song_snapshots` | Historical save states within a branch |
| `folders` | Hierarchical folders; Smart Folders store a JSON filter specification |
| `studio_autosave` | Per-user rolling autosave buffer for unsaved Studio work |
| `generation_records` | Audit log of every AI call: prompt, response excerpt, model, tokens, cost |

### User & Settings Tables

| Table | Purpose |
|---|---|
| `user_settings` | Font size, theme, color accent, AI defaults, keyboard shortcut overrides, accessibility flags |
| `knowledge_docs` | User-uploaded and system-provided documents for AI context injection |
| `terms` | 5,386 music keyword/style terms with tier, element type, definition, and verification status |
| `user_verified_terms` | Per-user term verification records |

### Billing Tables

| Table | Purpose |
|---|---|
| `subscriptions` | Per-user plan tier, Stripe customer/subscription IDs, BYOK discount flag, status |
| `usage_counters` | Per-user, per-period, per-counter quota usage (atomic, transactional) |
| `add_on_credits` | One-time purchased credits, decremented on use |
| `byok_keys` | Encrypted user API keys with provider, hint, and validation status |
| `billing_events` | Stripe webhook processing log (idempotency) |

### Search & Analytics Tables

| Table | Purpose |
|---|---|
| `search_event` | Log of every search query, plan, and result count |
| `search_result_clicks` | Click-through tracking per search result |
| `search_feedback` | User thumbs-up/down ratings on search results |
| `indexer_pass_log` | History of background indexing worker runs |
| `indexer_cost_log` | Per-call AI spend records for the embedding indexer |

### Security Tables

| Table | Purpose |
|---|---|
| `injection_offenders` | Users flagged for repeated prompt injection attempts |
| `injection_hits` | Individual prompt injection detection events |
| `offender_cleanup_log` | Audit log of offender cleanup scheduler runs |
| `hits_cleanup_log` | Audit log of injection hit cleanup scheduler runs |

### Cover Art Tables

| Table | Purpose |
|---|---|
| `cover_art_assets` | User-owned generated images with soft-delete |
| `branch_covers` | Attaches a cover asset to a specific song branch |

---

## API Reference

All routes are prefixed with `/api`. Auth-required routes validate the Clerk JWT via `requireAuth` middleware.

### Health

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/healthz` | Public | Server health check |

### Terms

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/terms` | Optional | Search/filter/list music terms. Params: `q`, `tier`, `elementType`, `limit`, `offset` |
| POST | `/terms/import` | Admin | Bulk import terms from Excel/CSV |
| PATCH | `/terms/:id/verified` | Admin | Set global verified status |

### User Terms

| Method | Route | Auth | Description |
|---|---|---|---|
| POST | `/user-terms/:termId/verify` | Required | Mark a term as personally verified |
| DELETE | `/user-terms/:termId/verify` | Required | Remove personal verification |

### Chat / Studio

| Method | Route | Auth | Description |
|---|---|---|---|
| POST | `/chat` | Required | Submit a generation prompt; returns streaming AI response |
| POST | `/chat/stream` | Required | Explicit streaming endpoint |

### Songs

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/songs` | Required | List user's saved songs |
| POST | `/songs` | Required | Create/save a new song |
| GET | `/songs/:id` | Required | Get a specific song |
| PATCH | `/songs/:id` | Required | Update song metadata or lyrics |
| DELETE | `/songs/:id` | Required | Soft-delete (moves to Trash) |
| GET | `/songs/starred` | Required | List starred songs |
| GET | `/songs/recents` | Required | List recently modified songs |
| POST | `/songs/import` | Required | Bulk import from file |

### Song Branches & Snapshots

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/songs/:id/branches` | Required | List all branches for a song |
| POST | `/songs/:id/branches` | Required | Create a new branch |
| GET | `/branches/:id/snapshots` | Required | List snapshots in a branch |
| POST | `/branches/:id/snapshots` | Required | Save a new snapshot to a branch |

### Folders

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/folders` | Required | List all folders |
| POST | `/folders` | Required | Create a folder |
| PATCH | `/folders/:id` | Required | Rename or update a folder |
| DELETE | `/folders/:id` | Required | Delete a folder |
| GET | `/folders/:id/songs` | Required | List songs in a folder |
| GET | `/folders/:id/export` | Required | Export folder as ZIP |

### Trash

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/trash` | Required | List trashed songs |
| POST | `/trash/:type/:id/restore` | Required | Restore a trashed item |
| DELETE | `/trash/empty` | Required | Permanently delete all trashed items |
| DELETE | `/trash/purge-all` | Required | Force-purge all trash without 30-day wait |

### Search

| Method | Route | Auth | Description |
|---|---|---|---|
| POST | `/search` | Required | Multi-layer hybrid search (FTS + tags + vector) |
| POST | `/search/similar` | Required | More-like-this search from a seed song |
| POST | `/search/feedback` | Required | Submit thumbs-up/down feedback on a result |
| POST | `/search/click` | Required | Record a click-through on a search result |

### Lyric Lens / Overview

| Method | Route | Auth | Description |
|---|---|---|---|
| POST | `/overview/arc` | Required | Compute narrative arc roles for each section |
| POST | `/overview/suggest-section` | Required | Generate or template-fill a missing section |
| POST | `/overview/explainer` | Required | Generate full Lyric Explainer (all three zoom levels) |
| POST | `/overview/explainer/section` | Required | Regenerate one section's explainer paragraph |

### Settings

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/settings` | Required | Get user settings |
| PATCH | `/settings` | Required | Update user settings |
| GET | `/settings/models` | Required | List AI models available on user's plan |

### Autosave

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/autosave/studio` | Required | Retrieve current autosave state |
| PUT | `/autosave/studio` | Required | Write autosave state |
| DELETE | `/autosave/studio` | Required | Clear autosave state |

### Billing

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/billing/plans` | Public | List all plan tiers and pricing |
| GET | `/billing/me` | Required | User's current plan, usage, and credit balances |
| POST | `/billing/checkout` | Required | Create Stripe Checkout session for subscription |
| POST | `/billing/portal` | Required | Create Stripe Customer Portal session |
| POST | `/billing/addon-checkout` | Required | Create Stripe Checkout session for an add-on pack |
| POST | `/billing/webhook` | Stripe signature | Receive and process Stripe webhook events |
| POST | `/billing/byok` | Required | Store an encrypted user API key |
| DELETE | `/billing/byok/:provider` | Required | Remove a stored key for a provider |

### Knowledge Base

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/knowledge` | Required | List active knowledge documents |
| GET | `/knowledge/:id` | Required | Get a specific document |
| POST | `/knowledge/import` | Required | Upload a new document (multipart, max 5 MB, `.txt`/`.md`) |
| DELETE | `/knowledge/:id` | Required | Delete a document |
| PATCH | `/knowledge/:id/toggle` | Required | Toggle a document's active state |

### Cover Art

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/cover-art/models` | Required | List available image generation models |
| GET | `/cover-art/assets` | Required | List user's cover art assets |
| POST | `/cover-art/generate` | Required | Generate new cover art (quota-gated) |
| POST | `/cover-art/lyric-prompt` | Required | Generate an image prompt from song lyrics |
| POST | `/cover-art/branches/:id/attach` | Required | Attach a cover art asset to a song branch |
| DELETE | `/cover-art/assets/:id` | Required | Soft-delete a cover art asset |

### Object Storage

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/storage/objects/*` | Required | Fetch a private object (ownership-gated — only the owner can access) |
| POST | `/storage/upload-url` | Required | Get a presigned upload URL |

### Help

| Method | Route | Auth | Description |
|---|---|---|---|
| POST | `/help/query` | Required | AI-powered help center search |

### Indexer

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/indexer/status` | Required | Current queue depth and last processed batch |

### Admin

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/admin/costs` | Admin | AI spend breakdown by model and route |
| GET | `/admin/hits-pass-log-cleanup/health` | Admin | Hits cleanup scheduler health |
| GET | `/admin/offender-pass-log-cleanup/health` | Admin | Offender cleanup scheduler health |

---

## Background Scheduler Jobs

Eight background jobs run automatically on server startup. They are registered with an interval and a `nextRunIn` delay to stagger their first execution.

| Job | Interval | First Run | Purpose |
|---|---|---|---|
| **Model Probe** | 7 days | 30 seconds | Pings all 20 AI model endpoints; records latency and pass/fail per model |
| **BYOK Revalidator** | 24 hours | 60 seconds | Re-tests all stored user API keys; marks broken keys |
| **Autosave Cleanup** | 24 hours | 2 minutes | Purges orphaned autosave rows for users with no saved songs |
| **Offender Cleanup** | 24 hours | 5 minutes | Clears expired prompt injection offender records (7-day retention) |
| **Hits Cleanup** | 1 hour | 5 minutes | Purges expired injection hit log entries |
| **Pass Log Cleanup** | 24 hours | 5 minutes | Trims indexer pass log rows older than 30 days |
| **Offender Pass Log Cleanup** | 24 hours | 5 minutes | Trims offender cleanup log rows older than 90 days |
| **Hits Pass Log Cleanup** | 24 hours | 5 minutes | Trims hits cleanup log rows older than 90 days |
| **Tag Indexer Worker** | Continuous polling | Immediate | Processes queue of songs needing tag extraction and embedding generation |
| **Spend Spike Alerter** | Periodic | 5 minutes | Monitors AI infrastructure costs for sudden increases |
| **Pricing Staleness Alerter** | Periodic | 5 minutes | Warns if internal model pricing tables are out of date |

---

## Search Pipeline

`POST /api/search` runs a four-layer hybrid search pipeline, merges and re-ranks results, and logs telemetry.

### Query Classifier

`src/search/classify.ts` normalizes the query and produces a `SearchPlan` with boolean flags:
- `useStructured` — SQL ORDER BY relevance scoring
- `useFts` — GIN full-text search
- `useTags` — keyword-style ILIKE matching
- `useVector` — pgvector cosine similarity

The classifier uses keyword pattern matching and tag extraction (`extractTagsFromQuery`) to decide which layers to activate and what per-layer boost weights to apply.

### Search Layers (run in parallel)

| Layer | Technique | Notes |
|---|---|---|
| Structured | SQL ORDER BY composite score | Combines starred, recency, title match, FTS rank, style match |
| FTS | GIN `ts_rank` on `fts_vector` column | Full-text search over lyrics and title |
| Tag | Keyword-style ILIKE | Deduplication applied; matches `keyword_styles` column |
| Vector | pgvector cosine distance | On `lyric_embedding` / `style_embedding`; degrades gracefully when pgvector unavailable |

### Merge & Re-rank

`src/search/merge.ts` combines all four layer results, applies the per-layer weights from the plan, deduplicates, and sorts by final composite score.

### More-Like-This Mode

When `seedSongId` is provided, the pipeline first verifies the requesting user owns the song, then fetches its embeddings and runs a vector similarity search. Cross-user seeds safely return 404.

### Telemetry

Every search logs to `search_event` (query, plan flags, result count, latency). Click-through is tracked via `POST /api/search/click`. User feedback (thumbs up/down) is stored in `search_feedback`. All telemetry writes are fire-and-forget — errors are swallowed and never cause a 500.

---

## Client-Side Analysis Libraries

Pure TypeScript utilities in `artifacts/lyric-assistant/src/lib/` that run entirely in the browser (no API calls):

| Library | Key Exports | Purpose |
|---|---|---|
| `lyric-parser.ts` | `parseLyrics(raw)` | Splits `[Section]`-delimited lyrics into typed sections and lines |
| `rhyme-engine.ts` | `RhymeSmithToolkit` | Phoneme dictionary, 6 rhyme categories, suitability scoring |
| `flow-analyzer.ts` | `lineSyllables()`, `analyzeFlow()` | Per-section syllable stats, rhythm outlier detection (>1.3 std dev) |
| `singability-engine.ts` | `analyzeSingability()` | 9 singability checks, 0–100 score |
| `song-overview.ts` | `buildSongOverview()` | Narrative arc, motifs, rhyme scheme map, global stats |
| `suggest-section.ts` | `getAllMissingSections()`, `insertSectionIntoLyrics()` | Detects structural gaps and computes correct insertion positions |
| `explainer-fingerprints.ts` | `songFingerprint()`, `sectionFingerprint()` | djb2 hash for stale-explainer detection without round-tripping |

---

## Request Validation

All API routes use shared Zod-based middleware from `artifacts/api-server/src/middleware/validate.ts`:

- `validateBody(schema)` — validates JSON request body
- `validateQuery(schema)` — validates URL query parameters
- `validateParams(schema)` — validates URL path parameters
- `validateFile(opts)` — validates uploaded file extension and size

`planGate` middleware is always placed **after** `validateBody` so invalid payloads do not consume quota.

---

## Security

- **Prompt injection detection** — all user inputs pass through a sanitization layer; detected injection attempts are logged to `injection_hits` and repeated offenders are flagged in `injection_offenders`
- **Object storage ownership gating** — `/api/storage/objects/*` checks the requesting user owns the asset row before returning bytes
- **Quota transaction locking** — all quota checks use `SELECT ... FOR UPDATE` to prevent race-condition overages
- **Webhook signature verification** — all Stripe webhooks are verified against `STRIPE_WEBHOOK_SECRET` with raw body
- **BYOK encryption** — API keys stored with AES-256-GCM; the key material never appears in logs or responses (only a 4-character hint is returned to the UI)
- **Cross-user isolation** — all database queries filter by `userId` from the verified JWT; the More-Like-This search endpoint explicitly checks song ownership before fetching embeddings

---

## Development & Validation

### CI/CD Pipeline

```
pnpm validate:ci
```

Runs the full suite: `format:check → lint → typecheck → test → build → audit`

### Validation Tiers

| Command | What it runs | When to use |
|---|---|---|
| `pnpm validate:quick` | Prettier auto-format + ESLint fix | During active development |
| `pnpm validate:commit` | Format check + TypeScript typecheck + lint | Before every commit (also runs as git pre-commit hook) |
| `pnpm validate:ci` | Full suite including tests, build, and audit | Before pushing; required to pass CI |
| `pnpm validate:ci:api` | Full suite, tests scoped to `api-server` only | When only backend files changed |
| `pnpm validate:ci:frontend` | Full suite, tests scoped to `lyric-assistant` only | When only frontend files changed |
| `pnpm validate:ci:no-build` | Full suite minus build step | When neither `package.json` nor `vite.config` changed |

### API Code Generation

Run after any OpenAPI spec changes:
```
pnpm --filter @workspace/api-spec run codegen
```

Regenerates `lib/api-client-react` (React Query hooks) and `lib/api-zod` (Zod validators) from the spec.

### Environment Variables

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `CLERK_SECRET_KEY` | Clerk server-side secret |
| `CLERK_PUBLISHABLE_KEY` | Clerk publishable key |
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk publishable key for Vite frontend |
| `STRIPE_SECRET_KEY` | Stripe API secret |
| `STRIPE_PUBLISHABLE_KEY` | Stripe publishable key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signature secret |
| `STRIPE_PRICE_CREATOR_MONTHLY` | Stripe price ID for Creator monthly |
| `STRIPE_PRICE_CREATOR_YEARLY` | Stripe price ID for Creator annual |
| `STRIPE_PRICE_PRO_MONTHLY` | Stripe price ID for Pro monthly |
| `STRIPE_PRICE_PRO_YEARLY` | Stripe price ID for Pro annual |
| `STRIPE_PRICE_ADDON_LYRIC_GEN_50` | Stripe price ID for lyric gen top-up pack |
| `STRIPE_COUPON_BYOK_CREATOR` | Stripe coupon ID for BYOK Creator discount |
| `STRIPE_COUPON_BYOK_PRO` | Stripe coupon ID for BYOK Pro discount |
| `BYOK_ENCRYPTION_KEY` | AES-256-GCM key for BYOK key storage |
| `MOONSHOT_API_KEY` | Moonshot API key for Kimi models |
| `OPENAI_EMBEDDING_API_KEY` | OpenAI key for embedding model |
| `DEFAULT_OBJECT_STORAGE_BUCKET_ID` | Replit Object Storage bucket ID |
| `PRIVATE_OBJECT_DIR` | Base path for private object storage |
| `PORT` | Server port (set by Replit runtime) |
| `BASE_PATH` | Vite base path (set by Replit runtime) |

### User Preferences

- **Language**: English (application language)
- **Code style**: TypeScript throughout; strict Prettier + ESLint with `--max-warnings 0`
