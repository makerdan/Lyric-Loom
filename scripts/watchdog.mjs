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
 *  - Forwards SIGTERM/SIGINT to the child and exits cleanly once the child exits.
 *  - Validates backoff constants and falls back to safe defaults if misconfigured.
 *  - Trips a circuit breaker after N rapid crashes within a rolling window.
 *    On the first trip the watchdog cools down for WATCHDOG_CB_COOLDOWN_MS
 *    (default 5 min), clears its rapid-crash history, and tries one final
 *    spawn. If the breaker trips again after that retry, it exits(1).
 */

import { spawn } from "node:child_process";
import { existsSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const LOCK_FILE = join(ROOT_DIR, ".agent-task-active");
const CRASH_LOG_FILE = join(ROOT_DIR, ".local", "watchdog-crash.log");

function log(msg) {
  const ts = new Date().toISOString();
  process.stdout.write(`[watchdog ${ts}] ${msg}\n`);
}

function validatePositiveFinite(raw, envName, defaultValue) {
  const value = Number(raw);
  if (Number.isFinite(value) && value > 0) return value;
  log(
    `WARNING: ${envName} resolved to ${raw} (non-positive or NaN). ` +
      `Falling back to safe default ${defaultValue}.`,
  );
  return defaultValue;
}

const LOCK_POLL_INTERVAL_MS = Number(process.env.WATCHDOG_LOCK_POLL_INTERVAL_MS ?? 10_000);
const LOCK_TTL_MS = Number(process.env.WATCHDOG_LOCK_TTL_MS ?? 30 * 60_000);

const BACKOFF_INITIAL_MS = validatePositiveFinite(
  process.env.WATCHDOG_BACKOFF_INITIAL_MS ?? 3_000,
  "WATCHDOG_BACKOFF_INITIAL_MS",
  3_000,
);
const BACKOFF_MAX_MS = validatePositiveFinite(
  process.env.WATCHDOG_BACKOFF_MAX_MS ?? 60_000,
  "WATCHDOG_BACKOFF_MAX_MS",
  60_000,
);
const STABLE_UPTIME_RESET_MS = validatePositiveFinite(
  process.env.WATCHDOG_STABLE_UPTIME_RESET_MS ?? 5 * 60_000,
  "WATCHDOG_STABLE_UPTIME_RESET_MS",
  5 * 60_000,
);
const CRASH_LOG_MAX_LINES = Number(process.env.WATCHDOG_CRASH_LOG_MAX_LINES ?? 500);

const DEFAULT_CB_THRESHOLD = 8;
const CB_THRESHOLD = validatePositiveFinite(
  process.env.WATCHDOG_CB_THRESHOLD ?? DEFAULT_CB_THRESHOLD,
  "WATCHDOG_CB_THRESHOLD",
  DEFAULT_CB_THRESHOLD,
);
const CB_WINDOW_MS = validatePositiveFinite(
  process.env.WATCHDOG_CB_WINDOW_MS ?? 60_000,
  "WATCHDOG_CB_WINDOW_MS",
  60_000,
);
const CB_COOLDOWN_MS = validatePositiveFinite(
  process.env.WATCHDOG_CB_COOLDOWN_MS ?? 5 * 60_000,
  "WATCHDOG_CB_COOLDOWN_MS",
  5 * 60_000,
);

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

let currentChild = null;
let shuttingDown = false;

function handleSignal(sig) {
  if (shuttingDown) return;
  shuttingDown = true;
  log(`Received ${sig}. Forwarding to child and shutting down gracefully…`);
  if (currentChild && !currentChild.killed) {
    currentChild.kill(sig);
  }
}

process.on("SIGTERM", () => handleSignal("SIGTERM"));
process.on("SIGINT", () => handleSignal("SIGINT"));

function appendCrashLog({ command, reason, uptimeMs, backoffMs, crashCount, outputLines }) {
  const entry = JSON.stringify({
    timestamp: new Date().toISOString(),
    command,
    reason,
    uptimeSeconds: Math.round(uptimeMs / 1000),
    backoffSeconds: backoffMs / 1000,
    crashCount,
    outputLines: outputLines ?? [],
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
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const poll = setInterval(() => {
      if (shuttingDown) {
        clearTimeout(timer);
        clearInterval(poll);
        resolve();
      }
    }, 50);
    setTimeout(() => clearInterval(poll), ms + 100);
  });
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
    if (shuttingDown) return;
    const age = lockAgeMs();
    if (age >= LOCK_TTL_MS) {
      log(
        `WARNING: Lock file exceeded TTL (${LOCK_TTL_MS / 60_000} min) while waiting. ` +
          `Assuming orphaned lock — ignoring and proceeding with restart.`,
      );
      return;
    }
    await sleep(LOCK_POLL_INTERVAL_MS);
    if (shuttingDown) return;
    if (existsSync(LOCK_FILE)) {
      log("Lock still present — retrying in 10 s…");
    }
  }
  log("Lock cleared. Proceeding with restart.");
}

async function run() {
  let backoffMs = BACKOFF_INITIAL_MS;
  let crashCount = 0;
  const rapidCrashTimestamps = [];
  // Tracks whether we've already used our one-shot cool-down + retry. Once
  // true, the next circuit-breaker trip exits(1) for good. We keep this as
  // a single use rather than reusable so a genuinely broken deploy still
  // surfaces a hard failure to the operator instead of looping silently.
  let cooldownUsed = false;

  const OUTPUT_BUFFER_CAP = 200;

  while (true) {
    const startedAt = Date.now();
    log(`Spawning: ${args.join(" ")}`);

    let outputBuffer = [];

    function pushToOutputBuffer(line) {
      outputBuffer.push(line);
      if (outputBuffer.length > OUTPUT_BUFFER_CAP) {
        outputBuffer = outputBuffer.slice(-OUTPUT_BUFFER_CAP);
      }
    }

    const child = spawn(args[0], args.slice(1), {
      stdio: ["inherit", "pipe", "pipe"],
      shell: false,
      env: process.env,
    });
    currentChild = child;

    let stdoutPartial = "";
    child.stdout.on("data", (chunk) => {
      const text = stdoutPartial + chunk.toString();
      const parts = text.split("\n");
      stdoutPartial = parts.pop();
      for (const line of parts) {
        process.stdout.write(line + "\n");
        pushToOutputBuffer(line);
      }
    });
    child.stdout.on("end", () => {
      if (stdoutPartial) {
        process.stdout.write(stdoutPartial + "\n");
        pushToOutputBuffer(stdoutPartial);
        stdoutPartial = "";
      }
    });

    let stderrPartial = "";
    child.stderr.on("data", (chunk) => {
      const text = stderrPartial + chunk.toString();
      const parts = text.split("\n");
      stderrPartial = parts.pop();
      for (const line of parts) {
        process.stderr.write(line + "\n");
        pushToOutputBuffer(line);
      }
    });
    child.stderr.on("end", () => {
      if (stderrPartial) {
        process.stderr.write(stderrPartial + "\n");
        pushToOutputBuffer(stderrPartial);
        stderrPartial = "";
      }
    });

    const exitResult = await new Promise((resolve) => {
      // Listen for "close" rather than "exit" so that piped stdout/stderr streams
      // are fully drained before we snapshot outputBuffer. Node emits "exit" before
      // stdio streams finish; "close" fires only after all streams have closed.
      child.on("close", (code, signal) => resolve({ code, signal }));
      child.on("error", (err) => {
        log(`ERROR spawning process: ${err.message}`);
        resolve({ code: 1, signal: null });
      });
    });

    currentChild = null;
    const { code, signal } = exitResult;
    const uptimeMs = Date.now() - startedAt;

    if (shuttingDown) {
      log("Watchdog shutting down gracefully after child exit.");
      process.exit(0);
    }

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

    const now = Date.now();
    rapidCrashTimestamps.push(now);
    while (rapidCrashTimestamps.length > 0 && now - rapidCrashTimestamps[0] > CB_WINDOW_MS) {
      rapidCrashTimestamps.shift();
    }
    if (rapidCrashTimestamps.length >= CB_THRESHOLD) {
      if (cooldownUsed) {
        log(
          `FATAL: ${rapidCrashTimestamps.length} crashes in the last ${CB_WINDOW_MS / 1000}s ` +
            `(threshold: ${CB_THRESHOLD}) after the cool-down retry already ran. ` +
            `Giving up.`,
        );
        process.exit(1);
      }
      log(
        `Circuit breaker tripped (${rapidCrashTimestamps.length} crashes in the last ` +
          `${CB_WINDOW_MS / 1000}s, threshold ${CB_THRESHOLD}). ` +
          `Cooling down for ${CB_COOLDOWN_MS / 1000}s before one final restart attempt…`,
      );
      appendCrashLog({
        command: args.join(" "),
        reason: `circuit-breaker-trip:${reason}`,
        uptimeMs,
        backoffMs,
        crashCount,
        outputLines: [...outputBuffer],
      });
      await sleep(CB_COOLDOWN_MS);
      if (shuttingDown) {
        log("Watchdog shutting down gracefully (signal received during cool-down).");
        process.exit(0);
      }
      cooldownUsed = true;
      rapidCrashTimestamps.length = 0;
      crashCount = 0;
      backoffMs = BACKOFF_INITIAL_MS;
      log("Cool-down complete — attempting one final restart.");
      continue;
    }

    appendCrashLog({
      command: args.join(" "),
      reason,
      uptimeMs,
      backoffMs,
      crashCount,
      outputLines: [...outputBuffer],
    });

    await waitForLockToClear();
    if (shuttingDown) {
      log("Watchdog shutting down gracefully (signal received during lock wait).");
      process.exit(0);
    }

    log(`Restart #${crashCount} — waiting ${backoffMs / 1000}s before respawning (backoff)…`);
    await sleep(backoffMs);

    if (shuttingDown) {
      log("Watchdog shutting down gracefully (signal received during backoff wait).");
      process.exit(0);
    }

    backoffMs = Math.min(backoffMs * 2, BACKOFF_MAX_MS);
  }
}

run().catch((err) => {
  console.error("[watchdog] Fatal error:", err);
  process.exit(1);
});
