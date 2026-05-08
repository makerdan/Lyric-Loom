#!/bin/bash
# Acquire the watchdog lock to pause auto-restarts during deploys or migrations.
# Pair with unlock.sh to release when finished.
LOCK_FILE="$(dirname "$0")/../.agent-task-active"
touch "$LOCK_FILE"
echo "[lock.sh] Watchdog lock acquired: $LOCK_FILE"
