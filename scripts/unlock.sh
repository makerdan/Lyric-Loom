#!/bin/bash
# Release the watchdog lock so auto-restarts can resume.
LOCK_FILE="$(dirname "$0")/../.agent-task-active"
rm -f "$LOCK_FILE"
echo "[unlock.sh] Watchdog lock released: $LOCK_FILE"
