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
- **Database**: PostgreSQL (Drizzle ORM)
- **AI**: OpenAI GPT-4o-mini via Replit AI Integrations
- **API Contract**: OpenAPI 3.1 + Orval codegen

## Key Features

1. **Chat Interface** (`/`) — Users describe songs, AI generates complete Suno packages split into 4 editable/copyable output boxes: Song Title, Lyrics, Keyword Styles, Style Description
2. **Knowledge Base** (`/knowledge`) — Upload and manage Suno knowledge documents (plain text/markdown) used as AI context
3. **Music Terms** (`/terms`) — Browse and full-text search ~5000 music keyword/style terms from an imported Excel file

## API Endpoints

- `GET /api/healthz` — Health check
- `POST /api/terms/import` — Upload Excel file with music terms (multipart)
- `GET /api/terms?q=&limit=&offset=` — Search/list terms
- `POST /api/knowledge/import` — Upload knowledge document (multipart)
- `GET /api/knowledge` — List knowledge documents
- `DELETE /api/knowledge/:id` — Delete a knowledge document
- `POST /api/chat` — Send message, receive AI-generated song output

## Database Schema

- `terms` — Music keywords/styles (id, keyword, definition, category, created_at)
- `knowledge_docs` — Suno knowledge documents (id, title, filename, content, created_at)
- `conversations` — Placeholder conversation table
- `messages` — Placeholder messages table

## Environment Variables

- `DATABASE_URL` — PostgreSQL connection string
- `AI_INTEGRATIONS_OPENAI_BASE_URL` — OpenAI API base URL (Replit AI Integration)
- `AI_INTEGRATIONS_OPENAI_API_KEY` — OpenAI API key (Replit AI Integration)
- `PORT` — Server/dev port (set by Replit)
- `BASE_PATH` — Vite base path (set by Replit)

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

### Tier 3 — CI (strict full suite)

```
pnpm validate:ci
```

The complete 6-gate suite — every check must pass with zero warnings before merging:

```
format:check → lint (--max-warnings 0) → typecheck → test → build → audit
```

### All 6 individual gates

```
pnpm run typecheck    # TypeScript across all packages
pnpm run format:check # Prettier
pnpm run lint         # ESLint --max-warnings 0
pnpm run test         # Vitest (55 tests: schema, parseAiResponse, mapExcelColumns)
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

- `POST /api/terms/import` — `.xlsx` or `.xls` only, max 50 MB
- `POST /api/knowledge/import` — `.txt`, `.md`, or `.text` only, max 5 MB

## AI Response Parsing

`artifacts/api-server/src/lib/parse-ai-response.ts` — strictly validates the AI JSON output against an exact 4-field schema (`songTitle`, `lyrics`, `keywordStyles`, `styleDescription`). Throws `AiParseError` for missing/empty fields or non-JSON responses.

## Excel Column Mapping

`artifacts/api-server/src/lib/map-excel-columns.ts` — normalizes Excel column aliases (keyword/Keyword/KEYWORD/term/name) to canonical DB field names. Skips rows with missing keyword or definition.

## Full-Text Search

The `terms` table has a PostgreSQL GIN index on `to_tsvector('english', keyword || ' ' || definition)` (created directly in DB, not in Drizzle schema). Search uses `to_tsquery` with `ts_rank` ordering — no ILIKE.

## Seeded Data

6 Suno knowledge documents are pre-seeded in the database covering:

- Suno Prompting Guide
- Suno Lyrics Best Practices
- Suno Genre Guide
- Suno Style Tags Reference
- Suno Advanced Techniques
- Suno Keyword Styles Examples
