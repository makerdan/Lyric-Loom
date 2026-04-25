import { describe, it, expect } from "vitest";
import {
  HealthCheckResponse,
  ImportTermsResponse,
  GetTermsQueryParams,
  SendChatMessageBody,
  SendChatMessageResponse,
  GetKnowledgeDocsResponseItem,
  getTermsQueryLimitDefault,
  getTermsQueryOffsetDefault,
} from "./api";

describe("API Zod schemas", () => {
  describe("HealthCheckResponse", () => {
    it("parses a valid health response", () => {
      const result = HealthCheckResponse.safeParse({ status: "ok" });
      expect(result.success).toBe(true);
    });

    it("rejects a missing status field", () => {
      const result = HealthCheckResponse.safeParse({});
      expect(result.success).toBe(false);
    });
  });

  describe("ImportTermsResponse", () => {
    it("parses valid import response", () => {
      const result = ImportTermsResponse.safeParse({
        imported: 100,
        skipped: 5,
        total: 105,
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.imported).toBe(100);
        expect(result.data.skipped).toBe(5);
        expect(result.data.total).toBe(105);
      }
    });
  });

  describe("GetTermsQueryParams", () => {
    it("has correct defaults", () => {
      expect(getTermsQueryLimitDefault).toBe(50);
      expect(getTermsQueryOffsetDefault).toBe(0);
    });

    it("parses query params with search", () => {
      const result = GetTermsQueryParams.safeParse({ q: "synthwave", limit: 10 });
      expect(result.success).toBe(true);
    });

    it("parses empty query params", () => {
      const result = GetTermsQueryParams.safeParse({});
      expect(result.success).toBe(true);
    });
  });

  describe("SendChatMessageBody", () => {
    it("parses a valid chat request", () => {
      const result = SendChatMessageBody.safeParse({
        message: "Write me a dark synthwave track",
        history: [
          { role: "user", content: "Hello" },
          { role: "assistant", content: "Hi there!" },
        ],
      });
      expect(result.success).toBe(true);
    });

    it("rejects missing message", () => {
      const result = SendChatMessageBody.safeParse({ history: [] });
      expect(result.success).toBe(false);
    });

    it("accepts empty history", () => {
      const result = SendChatMessageBody.safeParse({
        message: "Write me a song",
        history: [],
      });
      expect(result.success).toBe(true);
    });
  });

  describe("SendChatMessageResponse", () => {
    it("parses a valid chat response", () => {
      const result = SendChatMessageResponse.safeParse({
        songTitle: "Neon Rain",
        lyrics: "[Verse]\nWalking through the neon rain",
        keywordStyles: "synthwave, dark, electronic",
        styleDescription: "A dark synthwave track with pulsing synths.",
      });
      expect(result.success).toBe(true);
    });

    it("rejects missing required fields", () => {
      const result = SendChatMessageResponse.safeParse({
        songTitle: "Neon Rain",
      });
      expect(result.success).toBe(false);
    });
  });

  describe("GetKnowledgeDocsResponseItem", () => {
    it("parses a valid knowledge doc", () => {
      const result = GetKnowledgeDocsResponseItem.safeParse({
        id: 1,
        title: "Suno Guide",
        filename: "suno-guide.md",
        createdAt: "2024-01-01T00:00:00.000Z",
      });
      expect(result.success).toBe(true);
    });
  });
});
