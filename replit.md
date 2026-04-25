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

## Validation Gates

All 6 gates must pass:
```
pnpm run typecheck    # TypeScript across all packages
pnpm run format:check # Prettier
pnpm run lint         # ESLint
pnpm run test         # Vitest (12 schema validation tests)
pnpm run build        # Production build (api-server + lyric-assistant)
pnpm run audit        # pnpm audit --audit-level=critical
```

## Seeded Data

6 Suno knowledge documents are pre-seeded in the database covering:
- Suno Prompting Guide
- Suno Lyrics Best Practices
- Suno Genre Guide
- Suno Style Tags Reference
- Suno Advanced Techniques
- Suno Keyword Styles Examples
