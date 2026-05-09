import { describe, test, expect, afterEach } from "vitest";
import { spawn } from "node:child_process";
import { writeFileSync, unlinkSync, existsSync, utimesSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const __dirname = dirname(fileURLToPath(import.meta.url));
const WATCHDOG = resolve(__dirname, "watchdog.mjs");
const LOCK_FILE = resolve(__dirname, "..", ".agent-task-active");

const BACKOFF_INITIAL_MS = 80;
const BACKOFF_MAX_MS = 640;
const STABLE_UPTIME_RESET_MS = 400;
const LOCK_POLL_INTERVAL_MS = 40;

const FAST_ENV = {
  ...process.env,
  WATCHDOG_BACKOFF_INITIAL_MS: String(BACKOFF_INITIAL_MS),
  WATCHDOG_BACKOFF_MAX_MS: String(BACKOFF_MAX_MS),
  WATCHDOG_STABLE_UPTIME_RESET_MS: String(STABLE_UPTIME_RESET_MS),
  WATCHDOG_LOCK_POLL_INTERVAL_MS: String(LOCK_POLL_INTERVAL_MS),
};

const tracked = [];

afterEach(() => {
  for (const proc of tracked.splice(0)) {
    if (!proc.killed) proc.kill("SIGKILL");
  }
  if (existsSync(LOCK_FILE)) {
    try {
      unlinkSync(LOCK_FILE);
    } catch {}
  }
});

function spawnWatchdog(cmd, { env = FAST_ENV } = {}) {
  const proc = spawn("node", [WATCHDOG, ...cmd], {
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  tracked.push(proc);

  const lines = [];
  const onLine = (chunk) => {
    chunk
      .toString()
      .split("\n")
      .filter(Boolean)
      .forEach((l) => lines.push(l));
  };
  proc.stdout.on("data", onLine);
  proc.stderr.on("data", onLine);

  return { proc, lines };
}

function waitForPattern(lines, pattern, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const id = setInterval(() => {
      if (lines.some((l) => pattern.test(l))) {
        clearInterval(id);
        resolve();
      } else if (Date.now() - start >= timeoutMs) {
        clearInterval(id);
        reject(
          new Error(
            `Timed out after ${timeoutMs}ms waiting for ${pattern}. Lines so far:\n${lines.join("\n")}`,
          ),
        );
      }
    }, 20);
  });
}

function waitForExit(proc, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Process did not exit in time")), timeoutMs);
    proc.on("exit", (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal });
    });
  });
}

describe("watchdog", () => {
  test("re-spawns the process after a non-zero exit", async () => {
    const { lines } = spawnWatchdog(["node", "-e", "process.exit(1)"]);

    await waitForPattern(lines, /Restart #1/);
    await waitForPattern(lines, /Spawning.*node.*process\.exit/);
  });

  test("DISABLE_AUTO_RESTART stops the watchdog from restarting", async () => {
    const { proc, lines } = spawnWatchdog(["node", "-e", "process.exit(1)"], {
      env: { ...FAST_ENV, DISABLE_AUTO_RESTART: "true" },
    });

    const { code } = await waitForExit(proc);

    expect(code).not.toBe(0);
    expect(lines.some((l) => /not restarting/i.test(l))).toBe(true);
    expect(lines.filter((l) => /Spawning/i.test(l))).toHaveLength(1);
  });

  test("lock file halts restart until it is removed", async () => {
    writeFileSync(LOCK_FILE, "");

    const { lines } = spawnWatchdog(["node", "-e", "process.exit(1)"]);

    await waitForPattern(lines, /lock detected|lock file/i);

    const restartedBeforeUnlock = lines.some((l) => /Restart #1/i.test(l));
    expect(restartedBeforeUnlock).toBe(false);

    unlinkSync(LOCK_FILE);

    await waitForPattern(lines, /Restart #1/);
  });

  test("backoff delay doubles on each consecutive crash", async () => {
    const { lines } = spawnWatchdog(["node", "-e", "process.exit(1)"]);

    await waitForPattern(lines, /Restart #2/);

    const backoffLines = lines.filter((l) => /waiting.*before respawning/i.test(l));
    expect(backoffLines.length).toBeGreaterThanOrEqual(2);

    const extract = (line) => {
      const m = line.match(/waiting\s+([\d.]+)s/i);
      return m ? parseFloat(m[1]) : null;
    };

    const delays = backoffLines.map(extract).filter((v) => v !== null);
    expect(delays.length).toBeGreaterThanOrEqual(2);

    expect(delays[1]).toBeCloseTo(delays[0] * 2, 1);
  });

  test("ignores a stale lock file that has exceeded the TTL", async () => {
    const STALE_TTL_MS = 200;

    writeFileSync(LOCK_FILE, "");
    const staleTime = new Date(Date.now() - STALE_TTL_MS - 100);
    utimesSync(LOCK_FILE, staleTime, staleTime);

    const { lines } = spawnWatchdog(["node", "-e", "process.exit(1)"], {
      env: { ...FAST_ENV, WATCHDOG_LOCK_TTL_MS: String(STALE_TTL_MS) },
    });

    await waitForPattern(lines, /stale|orphaned|ignoring/i, 4000);

    expect(lines.some((l) => /stale|orphaned|ignoring/i.test(l))).toBe(true);

    await waitForPattern(lines, /Restart #1/);
  });

  test("circuit breaker cools down once and retries before giving up", async () => {
    // Setup: a process that always exits(1), threshold of 3 crashes within
    // a 10s window, and a tiny 200ms cool-down so the test runs fast. The
    // watchdog should:
    //   crashes 1–3 → CB trips → cool-down log → "final restart" log →
    //   crashes 4–6 → CB trips again with cooldownUsed=true → exit(1)
    const COOLDOWN_MS = 200;
    const env = {
      ...FAST_ENV,
      WATCHDOG_CB_THRESHOLD: "3",
      WATCHDOG_CB_WINDOW_MS: "10000",
      WATCHDOG_CB_COOLDOWN_MS: String(COOLDOWN_MS),
    };

    const { proc, lines } = spawnWatchdog(["node", "-e", "process.exit(1)"], { env });

    const { code } = await waitForExit(proc, 15000);

    // Cool-down was attempted exactly once.
    const cooldownLines = lines.filter((l) => /Cooling down for/i.test(l));
    expect(cooldownLines).toHaveLength(1);

    // The watchdog announced the final retry after the cool-down…
    expect(lines.some((l) => /Cool-down complete/i.test(l))).toBe(true);

    // …and ultimately gave up with the post-cool-down FATAL message.
    expect(lines.some((l) => /after the cool-down retry already ran/i.test(l))).toBe(true);
    expect(code).toBe(1);

    // Sanity: more than one spawn — confirms we actually re-attempted after
    // the cool-down rather than just logging and exiting.
    const spawnCount = lines.filter((l) => /Spawning:/i.test(l)).length;
    expect(spawnCount).toBeGreaterThanOrEqual(4);
  }, 20000);

  test("backoff resets to initial after stable uptime", async () => {
    const stableMs = STABLE_UPTIME_RESET_MS + 100;
    const counterFile = join(tmpdir(), `wd_test_${Date.now()}.txt`);

    const crashScript = [
      `const fs = require('fs');`,
      `const f = ${JSON.stringify(counterFile)};`,
      `const n = fs.existsSync(f) ? parseInt(fs.readFileSync(f,'utf8')) : 0;`,
      `fs.writeFileSync(f, String(n + 1));`,
      `if (n === 0) { process.exit(1); }`,
      `else if (n === 1) { setTimeout(() => process.exit(1), ${stableMs}); }`,
      `else { process.exit(0); }`,
    ].join(" ");

    const { proc, lines } = spawnWatchdog(["node", "-e", crashScript]);

    await waitForExit(proc, 10000);

    if (existsSync(counterFile)) unlinkSync(counterFile);

    const stableReset = lines.some((l) => /resetting backoff to initial/i.test(l));
    expect(stableReset).toBe(true);

    const backoffLines = lines.filter((l) => /waiting.*before respawning/i.test(l));
    const extract = (line) => {
      const m = line.match(/waiting\s+([\d.]+)s/i);
      return m ? parseFloat(m[1]) : null;
    };

    expect(backoffLines.length).toBeGreaterThanOrEqual(2);

    const delays = backoffLines.map(extract).filter((v) => v !== null);
    expect(delays.length).toBeGreaterThanOrEqual(2);

    const expectedInitialSec = BACKOFF_INITIAL_MS / 1000;
    expect(delays[delays.length - 1]).toBeCloseTo(expectedInitialSec, 1);
  });
});
