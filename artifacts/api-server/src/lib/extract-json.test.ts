import { describe, it, expect } from "vitest";
import { extractJsonFromAiResponse, AiJsonParseError } from "./extract-json";

describe("extractJsonFromAiResponse", () => {
  describe("clean JSON", () => {
    it("parses a plain JSON object", () => {
      expect(extractJsonFromAiResponse('{"a":1,"b":"two"}')).toEqual({ a: 1, b: "two" });
    });

    it("parses a plain JSON array", () => {
      expect(extractJsonFromAiResponse("[1,2,3]")).toEqual([1, 2, 3]);
    });

    it("trims leading and trailing whitespace", () => {
      expect(extractJsonFromAiResponse('   \n {"x":true}\n  ')).toEqual({ x: true });
    });
  });

  describe("fenced JSON", () => {
    it("strips a ```json``` code fence", () => {
      const raw = '```json\n{"hello":"world"}\n```';
      expect(extractJsonFromAiResponse(raw)).toEqual({ hello: "world" });
    });

    it("strips a bare ``` code fence", () => {
      const raw = '```\n{"n":42}\n```';
      expect(extractJsonFromAiResponse(raw)).toEqual({ n: 42 });
    });

    it("handles a fence around an array", () => {
      expect(extractJsonFromAiResponse("```json\n[1,2]\n```")).toEqual([1, 2]);
    });
  });

  describe("preamble and trailer", () => {
    it("extracts JSON when the model adds a preamble", () => {
      const raw = 'Sure, here is the JSON you asked for:\n{"ok":true}';
      expect(extractJsonFromAiResponse(raw)).toEqual({ ok: true });
    });

    it("extracts JSON when the model adds trailing commentary", () => {
      const raw = '{"ok":true}\n\nLet me know if you need anything else.';
      expect(extractJsonFromAiResponse(raw)).toEqual({ ok: true });
    });

    it("extracts JSON with both preamble and trailing prose", () => {
      const raw = 'Here you go:\n{"score":7,"label":"good"}\nThanks!';
      expect(extractJsonFromAiResponse(raw)).toEqual({ score: 7, label: "good" });
    });

    it("ignores braces inside string literals when locating the container", () => {
      const raw = 'Result:\n{"text":"this { is not } a brace"}\nDone';
      expect(extractJsonFromAiResponse(raw)).toEqual({ text: "this { is not } a brace" });
    });
  });

  describe("trailing commas", () => {
    it("recovers from a trailing comma inside an object", () => {
      const raw = '{"a":1,"b":2,}';
      expect(extractJsonFromAiResponse(raw)).toEqual({ a: 1, b: 2 });
    });

    it("recovers from a trailing comma inside an array", () => {
      const raw = "[1,2,3,]";
      expect(extractJsonFromAiResponse(raw)).toEqual([1, 2, 3]);
    });
  });

  describe("malformed JSON", () => {
    it("throws AiJsonParseError on an empty string", () => {
      expect(() => extractJsonFromAiResponse("")).toThrow(AiJsonParseError);
    });

    it("throws AiJsonParseError on whitespace-only input", () => {
      expect(() => extractJsonFromAiResponse("   \n\t  ")).toThrow(AiJsonParseError);
    });

    it("throws AiJsonParseError on non-string input", () => {
      expect(() => extractJsonFromAiResponse(undefined as unknown as string)).toThrow(
        AiJsonParseError,
      );
    });

    it("throws AiJsonParseError when there is no JSON at all", () => {
      expect(() => extractJsonFromAiResponse("just some prose, no json here")).toThrow(
        AiJsonParseError,
      );
    });

    it("throws AiJsonParseError on truncated JSON", () => {
      expect(() => extractJsonFromAiResponse('{"a": 1, "b": "incomplete')).toThrow(
        AiJsonParseError,
      );
    });

    it("attaches a non-empty detail to AiJsonParseError", () => {
      try {
        extractJsonFromAiResponse("nope");
      } catch (err) {
        expect(err).toBeInstanceOf(AiJsonParseError);
        expect((err as AiJsonParseError).detail).toBeTruthy();
        expect((err as AiJsonParseError).name).toBe("AiJsonParseError");
      }
    });
  });
});
