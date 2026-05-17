#!/usr/bin/env node
/**
 * check-watchdog-settings.mjs
 *
 * Asserts that all watchdog-wrapped services in this monorepo use identical
 * WATCHDOG_* env-var overrides in their [services.development] run commands.
 *
 * This prevents crash-tolerance settings (CB_THRESHOLD, CB_WINDOW_MS, etc.)
 * from drifting apart across services after one-off per-service edits.
 *
 * Exit 0 = all settings match (or only one watchdog-wrapped service exists).
 * Exit 1 = mismatch detected — prints a human-readable diff.
 */

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

const ARTIFACT_TOMLS = [
  "artifacts/api-server/.replit-artifact/artifact.toml",
  "artifacts/lyric-assistant/.replit-artifact/artifact.toml",
];

/**
 * Parse all WATCHDOG_KEY=value pairs from an inline shell command string.
 * Returns a plain object mapping each key to its string value.
 *
 * @param {string} runCommand
 * @returns {Record<string, string>}
 */
export function parseWatchdogVars(runCommand) {
  const vars = {};
  const re = /\b(WATCHDOG_[A-Z0-9_]+)=(\S+)/g;
  let m;
  while ((m = re.exec(runCommand)) !== null) {
    vars[m[1]] = m[2];
  }
  return vars;
}

/**
 * Extract the run command string from the [services.development] section of
 * an artifact.toml file.  Returns null when the section or key is absent.
 *
 * Only single-quoted and double-quoted inline strings are supported (matches
 * the format that the Replit artifact tooling actually emits).
 *
 * @param {string} tomlContent
 * @returns {string | null}
 */
export function extractDevRunCommand(tomlContent) {
  const m = tomlContent.match(
    /\[services\.development\][\s\S]*?\brun\s*=\s*(?:"([^"\\]*)"|'([^'\\]*)')/m,
  );
  if (!m) return null;
  return m[1] ?? m[2];
}

/**
 * Given an array of {path, vars} service descriptors, return an array of
 * human-readable difference strings.  An empty array means all services agree.
 *
 * @param {{ path: string; vars: Record<string, string> }[]} services
 * @returns {string[]}
 */
export function diffWatchdogSettings(services) {
  if (services.length < 2) return [];
  const [ref, ...rest] = services;
  const diffs = [];
  for (const svc of rest) {
    const allKeys = new Set([...Object.keys(ref.vars), ...Object.keys(svc.vars)]);
    for (const key of [...allKeys].sort()) {
      const a = ref.vars[key] ?? "(not set)";
      const b = svc.vars[key] ?? "(not set)";
      if (a !== b) {
        diffs.push(`  ${key}: ${ref.path} → ${a}   vs   ${svc.path} → ${b}`);
      }
    }
  }
  return diffs;
}

// ── main (only runs when executed directly, not when imported as a module) ──

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const services = [];

  for (const rel of ARTIFACT_TOMLS) {
    const full = resolve(ROOT, rel);
    let content;
    try {
      content = readFileSync(full, "utf8");
    } catch (err) {
      console.error(`check-watchdog-settings: cannot read ${rel}: ${err.message}`);
      process.exit(1);
    }

    const runCmd = extractDevRunCommand(content);
    if (runCmd === null) {
      console.error(
        `check-watchdog-settings: no [services.development] run = "..." found in ${rel}`,
      );
      process.exit(1);
    }

    if (!runCmd.includes("watchdog.mjs")) continue;

    services.push({ path: rel, vars: parseWatchdogVars(runCmd) });
  }

  if (services.length < 2) {
    console.log(
      "check-watchdog-settings: fewer than 2 watchdog-wrapped services found — nothing to compare.",
    );
    process.exit(0);
  }

  const diffs = diffWatchdogSettings(services);

  if (diffs.length > 0) {
    console.error("check-watchdog-settings: WATCHDOG_* settings differ between services:");
    for (const d of diffs) console.error(d);
    console.error(
      "\nUpdate all artifact.toml [services.development] run commands to use matching WATCHDOG_* values.",
    );
    process.exit(1);
  }

  const keys = Object.keys(services[0].vars).sort();
  if (keys.length === 0) {
    console.log(
      `check-watchdog-settings: all ${services.length} watchdog-wrapped services use watchdog defaults (no overrides).`,
    );
  } else {
    console.log(
      `check-watchdog-settings: all ${services.length} watchdog-wrapped services share identical settings:`,
    );
    for (const k of keys) console.log(`  ${k}=${services[0].vars[k]}`);
  }
  process.exit(0);
}
