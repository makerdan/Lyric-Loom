import { describe, it, expect, beforeEach } from "vitest";
import {
  canAttempt,
  recordFailure,
  recordSuccess,
  getState,
  resetBreaker,
  configureBreaker,
} from "./ai-circuit-breaker";

describe("ai-circuit-breaker", () => {
  let now = 1_000_000;

  beforeEach(() => {
    now = 1_000_000;
    configureBreaker({ failureThreshold: 5, cooldownMs: 60_000, now: () => now });
    resetBreaker();
  });

  it("starts closed and allows attempts", () => {
    expect(getState("openai")).toBe("closed");
    expect(canAttempt("openai")).toBe(true);
  });

  it("opens after the configured failure threshold", () => {
    for (let i = 0; i < 4; i++) recordFailure("openai");
    expect(getState("openai")).toBe("closed");
    recordFailure("openai");
    expect(getState("openai")).toBe("open");
    expect(canAttempt("openai")).toBe(false);
  });

  it("transitions to half-open after the cooldown elapses", () => {
    for (let i = 0; i < 5; i++) recordFailure("openai");
    expect(getState("openai")).toBe("open");
    now += 30_000;
    expect(canAttempt("openai")).toBe(false); // still cooling
    now += 30_000;
    expect(canAttempt("openai")).toBe(true); // canAttempt flips to half-open
    expect(getState("openai")).toBe("half-open");
  });

  it("re-opens immediately on a half-open probe failure", () => {
    for (let i = 0; i < 5; i++) recordFailure("openai");
    now += 60_000;
    canAttempt("openai");
    expect(getState("openai")).toBe("half-open");
    recordFailure("openai");
    expect(getState("openai")).toBe("open");
  });

  it("closes again on a successful probe", () => {
    for (let i = 0; i < 5; i++) recordFailure("openai");
    now += 60_000;
    canAttempt("openai");
    recordSuccess("openai");
    expect(getState("openai")).toBe("closed");
    // failure counter reset
    for (let i = 0; i < 4; i++) recordFailure("openai");
    expect(getState("openai")).toBe("closed");
  });

  it("tracks providers independently", () => {
    for (let i = 0; i < 5; i++) recordFailure("openai");
    expect(getState("openai")).toBe("open");
    expect(getState("poe")).toBe("closed");
    expect(canAttempt("poe")).toBe(true);
  });

  it("resetBreaker(provider) only clears that provider", () => {
    for (let i = 0; i < 5; i++) recordFailure("openai");
    for (let i = 0; i < 5; i++) recordFailure("poe");
    resetBreaker("openai");
    expect(getState("openai")).toBe("closed");
    expect(getState("poe")).toBe("open");
  });
});
