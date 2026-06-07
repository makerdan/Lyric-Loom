# Lyric Loom

Lyric Loom is a full-stack, AI-powered songwriting platform for musicians, lyricists, and producers. It combines multi-turn lyric generation, lyric analysis, cover art creation, and organized song management in one workspace.

## Overview

Lyric Loom is designed to support the full songwriting workflow: from first idea to finished lyrics, refinement, versioning, and related visual assets. It includes AI chat for generating songs, a dedicated analysis suite for improving lyrics, a song library with folders and version history, and a knowledge base for injecting writing context into generations.

The app uses quota-gated, transactional billing and supports subscription tiers, add-on credits, and Bring Your Own Key (BYOK) integrations for supported AI providers.

## Features

- **AI songwriting studio** with multi-turn chat, real-time streaming output, model selection, and editable outputs for song title, lyrics, keyword styles, and style description.
- **Autosave and version history** for Studio work, including rolling autosave snapshots and song snapshot/branch lineage.
- **Lyric Lens analysis suite** for deconstruction, singability scoring, rhyme discovery, stylistic rewrites, structured feedback, style discovery, and song overviews.
- **RhymeSmith** for phoneme-aware rhyme discovery across perfect rhymes, near rhymes, assonance, consonance, eye rhymes, and family rhymes.
- **Variant Forge** for generating multiple rewrites of a selected lyric line in different styles.
- **Song Library / Workspace** with hierarchical folders, smart folders, starred and recent views, trash, bulk actions, import, and ZIP export.
- **Song Lineage** view for inspecting branches and historical snapshots in an interactive tree.
- **Cover Art Studio** for generating, editing, organizing, and attaching AI-generated artwork to song branches.
- **Knowledge Base** for user and system documents that can be injected into AI context during lyric generation.
- **Music terms database** with search, filtering, verification, and full-text/trigram matching across thousands of curated music keywords.
- **Settings** for profile, appearance, AI preferences, accessibility, and keyboard shortcuts.
- **Pricing and billing** with Free, Creator, and Pro tiers, Stripe checkout, subscription management, and one-time add-on packs.
- **BYOK support** for connecting user-owned API keys with encrypted storage, validation, and automatic discounting.
- **Admin dashboard** with AI cost monitoring, scheduler health checks, search evaluation, and indexer status.
- **Search pipeline** with structured scoring, full-text search, tag matching, vector search, ranking, and telemetry.
- **Security and isolation** with authenticated API access, ownership-gated storage, quota locking, and prompt-injection monitoring.

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Express 5, Node.js 20, TypeScript |
| Frontend | React 19, Vite, TailwindCSS, shadcn/ui, Radix UI |
| Routing | Wouter |
| Authentication | Clerk |
| Database | PostgreSQL with Drizzle ORM |
| Vector search | pgvector |
| Full-text search | PostgreSQL GIN indexes, `pg_trgm` |
| AI providers | OpenAI, Anthropic, Google Gemini, Moonshot, Poe |
| Embeddings | OpenAI `text-embedding-3-small` |
| Image generation | FLUX, DALL-E 3, Google Imagen, Stable Diffusion, GPT-Image |
| Billing | Stripe |
| API contract | OpenAPI 3.1, Orval, React Query hooks, Zod validators |
| Storage | Replit Object Storage |

## Getting Started

The repository reference documents the application architecture and validation workflow, but it does not provide a complete local setup guide. The following environment variables are required or referenced by the project:

- `DATABASE_URL`
- `CLERK_SECRET_KEY`
- `CLERK_PUBLISHABLE_KEY`
- `VITE_CLERK_PUBLISHABLE_KEY`
- `STRIPE_SECRET_KEY`
- `STRIPE_PUBLISHABLE_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PRICE_CREATOR_MONTHLY`
- `STRIPE_PRICE_CREATOR_YEARLY`
- `STRIPE_PRICE_PRO_MONTHLY`
- `STRIPE_PRICE_PRO_YEARLY`
- `STRIPE_PRICE_ADDON_LYRIC_GEN_50`
- `STRIPE_COUPON_BYOK_CREATOR`
- `STRIPE_COUPON_BYOK_PRO`
- `BYOK_ENCRYPTION_KEY`
- `MOONSHOT_API_KEY`
- `OPENAI_EMBEDDING_API_KEY`
- `DEFAULT_OBJECT_STORAGE_BUCKET_ID`
- `PRIVATE_OBJECT_DIR`
- `PORT`
- `BASE_PATH`

Validation commands documented for the project:

- `pnpm validate:quick`
- `pnpm validate:commit`
- `pnpm validate:ci`
- `pnpm validate:ci:api`
- `pnpm validate:ci:frontend`
- `pnpm validate:ci:no-build`

API spec regeneration after OpenAPI changes:

- `pnpm --filter @workspace/api-spec run codegen`

## Project Structure

The repository is organized as a pnpm workspace monorepo:

- `artifacts/api-server/` — Express 5 API server
- `artifacts/lyric-assistant/` — React 19 + Vite frontend
- `artifacts/mockup-sandbox/` — component preview server for design tooling
- `artifacts/model-probe/` — standalone AI provider health-check runner
- `lib/api-spec/` — OpenAPI 3.1 spec and Orval codegen config
- `lib/api-client-react/` — generated React Query hooks
- `lib/api-zod/` — generated Zod validators
- `lib/db/` — Drizzle schema, migrations, and database client
- `lib/shared-config/` — billing tiers, feature gates, and quota limits
- `lib/rhyme-data/` — phoneme dictionary and rhyme engine data
- `lib/syllables/` — syllable counting utilities
- `scripts/` — build scripts, seed generators, and validation checks

## Deployment

The project is configured around a Replit-managed runtime, with a server port supplied through `PORT` and a Vite base path supplied through `BASE_PATH`. It also includes a Clerk proxy route (`/__clerk/*`) and ownership-gated private object storage access, which are relevant to deployment and hosting setup.

## Contributing / Conventions

- The codebase uses **TypeScript throughout**.
- Formatting and linting are enforced with **Prettier** and **ESLint**.
- The documented CI pipeline is `pnpm validate:ci`, which runs format check, lint, typecheck, tests, build, and audit.
- The project uses shared Zod-based validation middleware for request bodies, query parameters, path parameters, and file uploads.
- API changes require OpenAPI code generation to keep the React Query client and Zod validators in sync.


---

**References:**

[1] **January 23, 2026 - Replit Docs**
 <https://docs.replit.com/updates/2026/01/23/changelog>

[2] **Fix AI-Built Pages In Replit Canvas (Click To Edit Demo ... - YouTube**
 <https://www.youtube.com/watch?v=uuYYtr2ZHJg>

[3] **replit.md**
 <https://docs.replit.com/references/project-setup/replit-dot-md>

[4] **I Spent 6 Months Learning Replit. Here's What Actually Matters.**
 <https://www.youtube.com/watch?v=4nRGzZFG5v8&vl=en-US>

[5] **Replit – Build apps and sites with AI - Replit**
 <https://replit.com>

[6] **Building Replit Agent - Hard Lessons Learned - YouTube**
 <https://www.youtube.com/watch?v=RYde73eO7ok>

[7] **Replit: Vibe Code with AI Fast - App Store - Apple**
 <https://apps.apple.com/us/app/replit-vibe-code-with-ai-fast/id1614022293>

[8] **Build and deploy a markdown conversion app with Replit - YouTube**
 <https://www.youtube.com/watch?v=JNH2g53T3zE>