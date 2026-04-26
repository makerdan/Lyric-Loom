import { describe, it, expect } from "vitest";
import { getTokenCap } from "./config";
import { ALLOWED_MODELS, KIMI_MODELS, POE_MODELS } from "@workspace/shared-config";

const DEFAULT_CHAT_CAP = 8000;
const DEFAULT_REFINE_CAP = 6000;

const KIMI_CHAT_CAP = 10000;
const KIMI_REFINE_CAP = 8000;

const POE_CHAT_CAP = 10000;
const POE_REFINE_CAP = 8000;

function expectedCap(model: string, usage: "chat" | "refine"): number {
  if (KIMI_MODELS.has(model)) return usage === "chat" ? KIMI_CHAT_CAP : KIMI_REFINE_CAP;
  if (POE_MODELS.has(model)) return usage === "chat" ? POE_CHAT_CAP : POE_REFINE_CAP;
  return usage === "chat" ? DEFAULT_CHAT_CAP : DEFAULT_REFINE_CAP;
}

describe("getTokenCap", () => {
  describe("known models in ALLOWED_MODELS", () => {
    for (const model of ALLOWED_MODELS) {
      it(`${model} — chat cap is ${expectedCap(model, "chat")}`, () => {
        expect(getTokenCap(model, "chat")).toBe(expectedCap(model, "chat"));
      });

      it(`${model} — refine cap is ${expectedCap(model, "refine")}`, () => {
        expect(getTokenCap(model, "refine")).toBe(expectedCap(model, "refine"));
      });
    }
  });

  describe("unknown model falls back to defaults", () => {
    it("returns default chat cap for an unrecognised model", () => {
      expect(getTokenCap("totally-unknown-model-xyz", "chat")).toBe(DEFAULT_CHAT_CAP);
    });

    it("returns default refine cap for an unrecognised model", () => {
      expect(getTokenCap("totally-unknown-model-xyz", "refine")).toBe(DEFAULT_REFINE_CAP);
    });
  });

  describe("Kimi models have higher caps than the defaults", () => {
    it("kimi-k2.5 chat cap exceeds default", () => {
      expect(getTokenCap("kimi-k2.5", "chat")).toBeGreaterThan(DEFAULT_CHAT_CAP);
    });

    it("kimi-k2.5 refine cap exceeds default", () => {
      expect(getTokenCap("kimi-k2.5", "refine")).toBeGreaterThan(DEFAULT_REFINE_CAP);
    });
  });

  describe("Poe models have higher caps than the defaults", () => {
    for (const model of POE_MODELS) {
      it(`${model} chat cap exceeds default`, () => {
        expect(getTokenCap(model, "chat")).toBeGreaterThan(DEFAULT_CHAT_CAP);
      });

      it(`${model} refine cap exceeds default`, () => {
        expect(getTokenCap(model, "refine")).toBeGreaterThan(DEFAULT_REFINE_CAP);
      });
    }
  });
});
