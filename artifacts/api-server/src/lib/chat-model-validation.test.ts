import { describe, it, expect } from "vitest";
import { SendChatMessageBody, ALLOWED_CHAT_MODELS } from "@workspace/api-zod";

const basePayload = {
  message: "Write a song about the ocean",
  history: [],
};

describe("SendChatMessageBody — model field validation", () => {
  describe("invalid model values", () => {
    it("rejects an unknown model ID", () => {
      const result = SendChatMessageBody.safeParse({ ...basePayload, model: "gpt-99" });
      expect(result.success).toBe(false);
      if (!result.success) {
        const message = result.error.issues[0].message;
        expect(message).toBeTruthy();
      }
    });

    it("rejects a plausible-but-unlisted model", () => {
      const result = SendChatMessageBody.safeParse({ ...basePayload, model: "gpt-5" });
      expect(result.success).toBe(false);
    });

    it("rejects an empty string as a model", () => {
      const result = SendChatMessageBody.safeParse({ ...basePayload, model: "" });
      expect(result.success).toBe(false);
    });

    it("rejects a numeric model value", () => {
      const result = SendChatMessageBody.safeParse({ ...basePayload, model: 42 });
      expect(result.success).toBe(false);
    });
  });

  describe("valid model values", () => {
    for (const model of ALLOWED_CHAT_MODELS) {
      it(`accepts "${model}"`, () => {
        const result = SendChatMessageBody.safeParse({ ...basePayload, model });
        expect(result.success).toBe(true);
      });
    }

    it("accepts an omitted model field (model is optional)", () => {
      const result = SendChatMessageBody.safeParse(basePayload);
      expect(result.success).toBe(true);
    });

    it("accepts an explicit undefined model", () => {
      const result = SendChatMessageBody.safeParse({ ...basePayload, model: undefined });
      expect(result.success).toBe(true);
    });
  });

  describe("required fields still enforced alongside model", () => {
    it("rejects a valid model when message is missing", () => {
      const result = SendChatMessageBody.safeParse({ history: [], model: "o4-mini" });
      expect(result.success).toBe(false);
    });

    it("rejects a valid model when history is missing", () => {
      const result = SendChatMessageBody.safeParse({
        message: "Write me a song",
        model: "o4-mini",
      });
      expect(result.success).toBe(false);
    });
  });
});
