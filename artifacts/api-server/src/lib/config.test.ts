import { describe, it, expect } from "vitest";
import { getTokenCap } from "./config";
import { ALLOWED_MODELS } from "@workspace/shared-config";

const DEFAULT_CHAT_CAP = 8000;
const DEFAULT_REFINE_CAP = 6000;

const KIMI_CHAT_CAP = 10000;
const KIMI_REFINE_CAP = 8000;

const KIMI_MODELS = new Set(["kimi-k2", "kimi-k2.5"]);

describe("getTokenCap", () => {
  describe("known models in ALLOWED_MODELS", () => {
    for (const model of ALLOWED_MODELS) {
      const isKimi = KIMI_MODELS.has(model);

      it(`${model} — chat cap is ${isKimi ? KIMI_CHAT_CAP : DEFAULT_CHAT_CAP}`, () => {
        expect(getTokenCap(model, "chat")).toBe(isKimi ? KIMI_CHAT_CAP : DEFAULT_CHAT_CAP);
      });

      it(`${model} — refine cap is ${isKimi ? KIMI_REFINE_CAP : DEFAULT_REFINE_CAP}`, () => {
        expect(getTokenCap(model, "refine")).toBe(isKimi ? KIMI_REFINE_CAP : DEFAULT_REFINE_CAP);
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
    for (const model of ["kimi-k2", "kimi-k2.5"]) {
      it(`${model} chat cap exceeds default`, () => {
        expect(getTokenCap(model, "chat")).toBeGreaterThan(DEFAULT_CHAT_CAP);
      });

      it(`${model} refine cap exceeds default`, () => {
        expect(getTokenCap(model, "refine")).toBeGreaterThan(DEFAULT_REFINE_CAP);
      });
    }
  });
});
