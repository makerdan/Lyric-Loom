#!/usr/bin/env node
/**
 * watchdog.mjs — Auto-restart wrapper for dev servers.
 *
 * Usage:  node scripts/watchdog.mjs <cmd> [args...]
 *
 * Behaviour:
 *  - Spawns the given command as a child process.
 *  - Forwards all stdout / stderr so workflow logs stay readable.
 *  - On unexpected exit (crash / signal) checks for .agent-task-active lock.
 *    If the lock is present, polls every 10 s until it clears.
 *  - After the lock clears, waits a backoff delay before re-spawning.
 *    Backoff: starts at 3 s, doubles on each consecutive crash, capped at 60 s.
 *    Resets to 3 s after 5 minutes of stable uptime.
 *  - Respects DISABLE_AUTO_RESTART=true to turn off restart behaviour entirely.
 *  - Exits with code 0 when the child exits cleanly (code 0, no signal).
 */

import { spawn } from "node:child_process";
import { existsSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const LOCK_FILE = join(ROOT_DIR, ".agent-task-active");
const CRASH_LOG_FILE = join(ROOT_DIR, ".local", "watchdog-crash.log");
const LOCK_POLL_INTERVAL_MS = Number(process.env.WATCHDOG_LOCK_POLL_INTERVAL_MS ?? 10_000);
const LOCK_TTL_MS = Number(process.env.WATCHDOG_LOCK_TTL_MS ?? 30 * 60_000);
const BACKOFF_INITIAL_MS = Number(process.env.WATCHDOG_BACKOFF_INITIAL_MS ?? 3_000);
const BACKOFF_MAX_MS = Number(process.env.WATCHDOG_BACKOFF_MAX_MS ?? 60_000);
const STABLE_UPTIME_RESET_MS = Number(process.env.WATCHDOG_STABLE_UPTIME_RESET_MS ?? 5 * 60_000);
const CRASH_LOG_MAX_LINES = Number(process.env.WATCHDOG_CRASH_LOG_MAX_LINES ?? 500);

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error("[watchdog] ERROR: No command provided.");
  console.error("Usage: node scripts/watchdog.mjs <cmd> [args...]");
  process.exit(1);
}

const DISABLE = process.env.DISABLE_AUTO_RESTART === "true";
if (DISABLE) {
  console.log("[watchdog] DISABLE_AUTO_RESTART=true — running without restart wrapper.");
}

function log(msg) {
  const ts = new Date().toISOString();
  process.stdout.write(`[watchdog ${ts}] ${msg}\n`);
}

function appendCrashLog({ command, reason, uptimeMs, backoffMs, crashCount }) {
  const entry = JSON.stringify({
    timestamp: new Date().toISOString(),
    command,
    reason,
    uptimeSeconds: Math.round(uptimeMs / 1000),
    backoffSeconds: backoffMs / 1000,
    crashCount,
  });
  try {
    let lines = [];
    if (existsSync(CRASH_LOG_FILE)) {
      const raw = readFileSync(CRASH_LOG_FILE, "utf8").trim();
      if (raw) lines = raw.split("\n").filter(Boolean);
    }
    lines.push(entry);
    if (lines.length > CRASH_LOG_MAX_LINES) {
      lines = lines.slice(-CRASH_LOG_MAX_LINES);
    }
    writeFileSync(CRASH_LOG_FILE, lines.join("\n") + "\n", "utf8");
  } catch (err) {
    log(`WARNING: Could not write to crash log (${CRASH_LOG_FILE}): ${err.message}`);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function lockAgeMs() {
  try {
    return Date.now() - statSync(LOCK_FILE).mtimeMs;
  } catch {
    return 0;
  }
}

async function waitForLockToClear() {
  if (!existsSync(LOCK_FILE)) return;

  if (lockAgeMs() >= LOCK_TTL_MS) {
    log(
      `WARNING: Lock file is stale (age ≥ ${LOCK_TTL_MS / 60_000} min). ` +
        `Assuming orphaned lock — ignoring and proceeding with restart.`,
    );
    return;
  }

  log("Agent task lock detected (.agent-task-active). Holding restart until lock clears…");
  while (existsSync(LOCK_FILE)) {
    const age = lockAgeMs();
    if (age >= LOCK_TTL_MS) {
      log(
        `WARNING: Lock file exceeded TTL (${LOCK_TTL_MS / 60_000} min) while waiting. ` +
          `Assuming orphaned lock — ignoring and proceeding with restart.`,
      );
      return;
    }
    await sleep(LOCK_POLL_INTERVAL_MS);
    if (existsSync(LOCK_FILE)) {
      log("Lock still present — retrying in 10 s…");
    }
  }
  log("Lock cleared. Proceeding with restart.");
}

async function run() {
  let backoffMs = BACKOFF_INITIAL_MS;
  let crashCount = 0;

  while (true) {
    const startedAt = Date.now();
    log(`Spawning: ${args.join(" ")}`);

    const child = spawn(args[0], args.slice(1), {
      stdio: "inherit",
      shell: false,
      env: process.env,
    });

    const exitResult = await new Promise((resolve) => {
      child.on("exit", (code, signal) => resolve({ code, signal }));
      child.on("error", (err) => {
        log(`ERROR spawning process: ${err.message}`);
        resolve({ code: 1, signal: null });
      });
    });

    const { code, signal } = exitResult;
    const uptimeMs = Date.now() - startedAt;

    if (code === 0 && signal === null) {
      log("Process exited cleanly (code 0). Watchdog stopping.");
      process.exit(0);
    }

    const reason = signal ? `signal ${signal}` : `exit code ${code}`;
    log(`Process terminated unexpectedly (${reason}) after ${Math.round(uptimeMs / 1000)}s.`);

    if (DISABLE) {
      log("DISABLE_AUTO_RESTART=true — not restarting.");
      process.exit(code ?? 1);
    }

    if (uptimeMs >= STABLE_UPTIME_RESET_MS) {
      if (crashCount > 0) {
        log("Uptime was stable (≥5 min). Resetting backoff to initial value.");
      }
      backoffMs = BACKOFF_INITIAL_MS;
      crashCount = 0;
    }

    crashCount += 1;

    appendCrashLog({
      command: args.join(" "),
      reason,
      uptimeMs,
      backoffMs,
      crashCount,
    });

    await waitForLockToClear();

    log(`Restart #${crashCount} — waiting ${backoffMs / 1000}s before respawning (backoff)…`);
    await sleep(backoffMs);

    backoffMs = Math.min(backoffMs * 2, BACKOFF_MAX_MS);
  }
}

run().catch((err) => {
  console.error("[watchdog] Fatal error:", err);
  process.exit(1);
});
