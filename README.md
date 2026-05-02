# AI Lyric Assistant

A full-stack, AI-powered songwriting workspace built around the Suno music platform. Users describe the song they want and the AI assembles a complete Suno-ready package: title options, lyrics, keyword styles, and a style description.

## Artifacts

This is a pnpm monorepo containing the following artifacts:

- **API Server** (`artifacts/api-server`) — Express 5 + TypeScript backend (`@workspace/api-server`).
- **AI Lyric Assistant** (`artifacts/lyric-assistant`) — React 19 + Vite frontend (`@workspace/lyric-assistant`).
- **Canvas** (`artifacts/mockup-sandbox`) — Vite-based component preview server used for design exploration (`@workspace/mockup-sandbox`).

Shared libraries live under `lib/` (OpenAPI spec, generated React Query hooks, generated Zod validators, Drizzle schema, AI integration wrappers, etc.).

## Getting started

```bash
pnpm install
```

Each artifact runs through its own dev workflow:

```bash
pnpm --filter @workspace/api-server run dev
pnpm --filter @workspace/lyric-assistant run dev
pnpm --filter @workspace/mockup-sandbox run dev
```

After editing the OpenAPI spec, regenerate the typed client:

```bash
pnpm --filter @workspace/api-spec run codegen
```

## How CI works

Every push and pull request is validated by the `CI` GitHub Actions workflow (`.github/workflows/ci.yml`), which runs:

```bash
pnpm install --frozen-lockfile
pnpm validate:ci
```

`validate:ci` chains the full quality gate: API patch check → Prettier check → ESLint (zero warnings) → TypeScript → Vitest → production build → `pnpm audit`. A failed run blocks the PR.

A second job in the same workflow runs only on push to `main`. It looks at the last commit that touched `README.md`, collects every commit since (skipping any with `[skip ci]` in the subject), prepends a dated entry inside the `<!-- CHANGELOG:START -->` / `<!-- CHANGELOG:END -->` markers (newest first, capped at the most recent 50 commit entries), and commits the result back to `main` with `[skip ci]` so it does not loop. The auto-commit uses the default `GITHUB_TOKEN` — no extra secrets are required.

If you see commits showing up in this README that you did not hand-write, that is the auto-changelog job doing its work.

## Recent Changes

<!-- CHANGELOG:START -->
<!-- CHANGELOG:END -->
