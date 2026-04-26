#!/bin/bash
set -e
pnpm install --frozen-lockfile
pnpm --filter @workspace/api-client-react run build
pnpm --filter db push
