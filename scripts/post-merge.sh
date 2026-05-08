#!/bin/bash
set -e

# Signal to the watchdog that an agent task is active so it holds off on
# auto-restarting servers during this setup window.
LOCK_FILE="$(dirname "$0")/../.agent-task-active"
touch "$LOCK_FILE"

cleanup() {
  rm -f "$LOCK_FILE"
}
trap cleanup EXIT

pnpm install --frozen-lockfile
pnpm --filter @workspace/api-client-react run build
