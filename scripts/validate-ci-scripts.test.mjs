import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { describe, it, expect } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(resolve(__dirname, "../package.json"), "utf-8"));

const CI_SCRIPTS = [
  "validate:ci",
  "validate:ci:api",
  "validate:ci:frontend",
  "validate:ci:no-build",
];

const EXPECTED_GATE =
  "pnpm run check:api-patch && pnpm run check:watchdog-settings && pnpm run format:check && pnpm run lint && pnpm run typecheck";

describe("CI scripts gate sequence", () => {
  it("all four validate:ci scripts exist in package.json", () => {
    for (const name of CI_SCRIPTS) {
      expect(pkg.scripts, `missing script: ${name}`).toHaveProperty(name);
    }
  });

  it("all four validate:ci scripts share the same gate prefix", () => {
    const prefixes = CI_SCRIPTS.map((name) => {
      const script = pkg.scripts[name];
      return script.slice(0, EXPECTED_GATE.length);
    });

    const [first, ...rest] = prefixes;
    for (let i = 0; i < rest.length; i++) {
      expect(rest[i]).toBe(
        first,
        `"${CI_SCRIPTS[i + 1]}" gate prefix differs from "${CI_SCRIPTS[0]}"`,
      );
    }
  });

  it(`each validate:ci script begins with the expected gate sequence`, () => {
    for (const name of CI_SCRIPTS) {
      const script = pkg.scripts[name];
      expect(script).toMatch(
        new RegExp(`^${EXPECTED_GATE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
        `"${name}" does not start with the expected gate sequence`,
      );
    }
  });
});
