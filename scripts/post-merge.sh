#!/bin/bash
set -e

# Signal to the watchdog that an agent task is active so it holds off on
# auto-restarting servers during this setup window.
"$(dirname "$0")/lock.sh"

cleanup() {
  "$(dirname "$0")/unlock.sh"
}
trap cleanup EXIT

pnpm install --frozen-lockfile
pnpm --filter @workspace/api-client-react run build
