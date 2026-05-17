import { describe, it, expect } from "vitest";
import {
  parseWatchdogVars,
  extractDevRunCommand,
  diffWatchdogSettings,
} from "./check-watchdog-settings.mjs";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

const ARTIFACT_TOMLS = [
  "artifacts/api-server/.replit-artifact/artifact.toml",
  "artifacts/lyric-assistant/.replit-artifact/artifact.toml",
];

// ── unit tests ──────────────────────────────────────────────────────────────

describe("parseWatchdogVars", () => {
  it("extracts a single WATCHDOG_* variable", () => {
    expect(parseWatchdogVars("WATCHDOG_CB_THRESHOLD=8 node watchdog.mjs pnpm run dev")).toEqual({
      WATCHDOG_CB_THRESHOLD: "8",
    });
  });

  it("extracts multiple WATCHDOG_* variables", () => {
    expect(
      parseWatchdogVars(
        "WATCHDOG_CB_THRESHOLD=8 WATCHDOG_CB_WINDOW_MS=90000 node watchdog.mjs pnpm run dev",
      ),
    ).toEqual({
      WATCHDOG_CB_THRESHOLD: "8",
      WATCHDOG_CB_WINDOW_MS: "90000",
    });
  });

  it("ignores non-WATCHDOG env vars", () => {
    expect(
      parseWatchdogVars("NODE_ENV=development WATCHDOG_CB_THRESHOLD=5 node watchdog.mjs"),
    ).toEqual({ WATCHDOG_CB_THRESHOLD: "5" });
  });

  it("returns empty object when no WATCHDOG_* vars are present", () => {
    expect(parseWatchdogVars("node watchdog.mjs pnpm run dev")).toEqual({});
  });

  it("returns empty object for an empty string", () => {
    expect(parseWatchdogVars("")).toEqual({});
  });
});

describe("extractDevRunCommand", () => {
  it("extracts the run value from a [services.development] section", () => {
    const toml = `
[services]
name = "web"

[services.development]
run = "WATCHDOG_CB_THRESHOLD=8 node watchdog.mjs pnpm run dev"

[services.production]
build = ["pnpm", "run", "build"]
`;
    expect(extractDevRunCommand(toml)).toBe(
      "WATCHDOG_CB_THRESHOLD=8 node watchdog.mjs pnpm run dev",
    );
  });

  it("returns null when [services.development] section is absent", () => {
    const toml = `
[services]
name = "web"
`;
    expect(extractDevRunCommand(toml)).toBeNull();
  });

  it("returns null when run key is absent inside [services.development]", () => {
    const toml = `
[services.development]
env = "NODE_ENV=development"
`;
    expect(extractDevRunCommand(toml)).toBeNull();
  });

  it("handles a run value surrounded by single quotes", () => {
    const toml = `
[services.development]
run = 'node watchdog.mjs pnpm run dev'
`;
    expect(extractDevRunCommand(toml)).toBe("node watchdog.mjs pnpm run dev");
  });
});

describe("diffWatchdogSettings", () => {
  it("returns no diffs when fewer than 2 services are provided", () => {
    expect(diffWatchdogSettings([])).toEqual([]);
    expect(
      diffWatchdogSettings([{ path: "a/artifact.toml", vars: { WATCHDOG_CB_THRESHOLD: "8" } }]),
    ).toEqual([]);
  });

  it("returns no diffs when two services have identical settings", () => {
    expect(
      diffWatchdogSettings([
        { path: "a/artifact.toml", vars: { WATCHDOG_CB_THRESHOLD: "8" } },
        { path: "b/artifact.toml", vars: { WATCHDOG_CB_THRESHOLD: "8" } },
      ]),
    ).toEqual([]);
  });

  it("reports a diff when a key differs between services", () => {
    const diffs = diffWatchdogSettings([
      { path: "a/artifact.toml", vars: { WATCHDOG_CB_THRESHOLD: "5" } },
      { path: "b/artifact.toml", vars: { WATCHDOG_CB_THRESHOLD: "8" } },
    ]);
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toContain("WATCHDOG_CB_THRESHOLD");
    expect(diffs[0]).toContain("5");
    expect(diffs[0]).toContain("8");
  });

  it("reports a diff when a key is present in one service but not the other", () => {
    const diffs = diffWatchdogSettings([
      {
        path: "a/artifact.toml",
        vars: { WATCHDOG_CB_THRESHOLD: "8", WATCHDOG_CB_WINDOW_MS: "90000" },
      },
      { path: "b/artifact.toml", vars: { WATCHDOG_CB_THRESHOLD: "8" } },
    ]);
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toContain("WATCHDOG_CB_WINDOW_MS");
    expect(diffs[0]).toContain("(not set)");
  });

  it("reports multiple diffs when several keys differ", () => {
    const diffs = diffWatchdogSettings([
      {
        path: "a/artifact.toml",
        vars: { WATCHDOG_CB_THRESHOLD: "5", WATCHDOG_CB_WINDOW_MS: "60000" },
      },
      {
        path: "b/artifact.toml",
        vars: { WATCHDOG_CB_THRESHOLD: "8", WATCHDOG_CB_WINDOW_MS: "90000" },
      },
    ]);
    expect(diffs).toHaveLength(2);
  });

  it("returns no diffs when both services have no WATCHDOG_* overrides", () => {
    expect(
      diffWatchdogSettings([
        { path: "a/artifact.toml", vars: {} },
        { path: "b/artifact.toml", vars: {} },
      ]),
    ).toEqual([]);
  });
});

// ── integration test — catches real drift ───────────────────────────────────

describe("artifact.toml watchdog settings — integration", () => {
  it("all watchdog-wrapped services have identical WATCHDOG_* overrides", () => {
    const services = [];

    for (const rel of ARTIFACT_TOMLS) {
      const full = resolve(ROOT, rel);
      let content;
      try {
        content = readFileSync(full, "utf8");
      } catch (err) {
        throw new Error(`Cannot read ${rel}: ${err.message}`);
      }

      const runCmd = extractDevRunCommand(content);
      expect(runCmd, `[services.development] run command missing in ${rel}`).not.toBeNull();

      if (!runCmd.includes("watchdog.mjs")) continue;

      services.push({ path: rel, vars: parseWatchdogVars(runCmd) });
    }

    const diffs = diffWatchdogSettings(services);
    expect(diffs, `WATCHDOG_* settings differ between services:\n${diffs.join("\n")}`).toEqual([]);
  });
});
