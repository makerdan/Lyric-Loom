import { describe, it, expect } from "vitest";
import { parseAiResponse, AiParseError } from "./parse-ai-response";

const validOutput = {
  songTitle: "Neon Rain",
  lyrics:
    "[Verse 1]\nWalking through the neon rain\nElectric lights reflect on wet cobblestones\nA city breathing smoke and synth\nEcho chambers carved from chrome and bone\n\n[Pre-Chorus]\nThe signal fades but never dies\nPulsing underneath the midnight skies\n\n[Chorus]\nNeon rain, wash it all away\nCircuit hearts that learned to pray\nNeon rain, flood the empty street\nWhere the lost and lonely meet\n\n[Verse 2]\nShadows flicker on the overpass\nA ghost in static, moving through the glass",
  keywordStyles: "synthwave, dark, electronic, reverb",
  styleDescription: "A dark synthwave track with pulsing synths and reverb.",
  excludeStyles: "acoustic, folk, country, upbeat pop",
  alternativeTitles: [
    "Rain in Neon",
    "Electric Storm",
    "Pulse of Night",
    "Dark Signal",
    "Synthetic Rain",
    "Night Circuit",
    "Neon Pulse",
    "Storm Drive",
    "Circuit Rain",
    "Electric Drift",
  ],
};

describe("parseAiResponse", () => {
  describe("valid responses", () => {
    it("parses a complete valid JSON response", () => {
      const result = parseAiResponse(JSON.stringify(validOutput));
      expect(result).toEqual(validOutput);
    });

    it("returns all required fields", () => {
      const result = parseAiResponse(JSON.stringify(validOutput));
      expect(result.songTitle).toBeDefined();
      expect(result.lyrics).toBeDefined();
      expect(result.keywordStyles).toBeDefined();
      expect(result.styleDescription).toBeDefined();
      expect(result.excludeStyles).toBeDefined();
      expect(result.alternativeTitles).toBeDefined();
    });

    it("handles multi-line lyrics", () => {
      const input = {
        ...validOutput,
        lyrics:
          "[Verse 1]\nLine one\nLine two\nLine three continues the verse\nLine four builds momentum\nLine five wraps the verse\n\n[Chorus]\nChorus line one soaring high\nChorus line two reaching the sky\nChorus line three holds the feeling\nChorus line four keeps you believing\n\n[Verse 2]\nLine one of the second verse now\nLine two exploring deeper somehow\nLine three and the melody flows\nLine four as the emotion grows\nLine five brings it back around",
      };
      const result = parseAiResponse(JSON.stringify(input));
      expect(result.lyrics).toContain("[Chorus]");
    });
  });

  describe("malformed JSON", () => {
    it("throws AiParseError for non-JSON string", () => {
      expect(() => parseAiResponse("not json at all")).toThrow(AiParseError);
    });

    it("throws AiParseError for empty string", () => {
      expect(() => parseAiResponse("")).toThrow(AiParseError);
    });

    it("throws AiParseError for whitespace-only string", () => {
      expect(() => parseAiResponse("   ")).toThrow(AiParseError);
    });

    it("throws AiParseError for truncated JSON", () => {
      expect(() => parseAiResponse('{"songTitle": "Incomplete')).toThrow(AiParseError);
    });

    it("throws AiParseError for JSON array instead of object", () => {
      expect(() => parseAiResponse('[{"songTitle": "x"}]')).toThrow(AiParseError);
    });

    it("throws AiParseError for JSON null", () => {
      expect(() => parseAiResponse("null")).toThrow(AiParseError);
    });

    it("throws AiParseError for a bare string", () => {
      expect(() => parseAiResponse('"just a string"')).toThrow(AiParseError);
    });
  });

  describe("missing keys", () => {
    it("throws AiParseError when songTitle is missing", () => {
      const { songTitle: _s, ...rest } = validOutput;
      expect(() => parseAiResponse(JSON.stringify(rest))).toThrow(AiParseError);
    });

    it("throws AiParseError when lyrics is missing", () => {
      const { lyrics: _l, ...rest } = validOutput;
      expect(() => parseAiResponse(JSON.stringify(rest))).toThrow(AiParseError);
    });

    it("throws AiParseError when keywordStyles is missing", () => {
      const { keywordStyles: _k, ...rest } = validOutput;
      expect(() => parseAiResponse(JSON.stringify(rest))).toThrow(AiParseError);
    });

    it("throws AiParseError when styleDescription is missing", () => {
      const { styleDescription: _sd, ...rest } = validOutput;
      expect(() => parseAiResponse(JSON.stringify(rest))).toThrow(AiParseError);
    });

    it("throws AiParseError when all fields are missing (empty object)", () => {
      expect(() => parseAiResponse("{}")).toThrow(AiParseError);
    });
  });

  describe("empty string values", () => {
    it("throws AiParseError when songTitle is empty string", () => {
      expect(() => parseAiResponse(JSON.stringify({ ...validOutput, songTitle: "" }))).toThrow(
        AiParseError,
      );
    });

    it("throws AiParseError when lyrics is empty string", () => {
      expect(() => parseAiResponse(JSON.stringify({ ...validOutput, lyrics: "" }))).toThrow(
        AiParseError,
      );
    });

    it("throws AiParseError when keywordStyles is empty string", () => {
      expect(() => parseAiResponse(JSON.stringify({ ...validOutput, keywordStyles: "" }))).toThrow(
        AiParseError,
      );
    });

    it("throws AiParseError when styleDescription is empty string", () => {
      expect(() =>
        parseAiResponse(JSON.stringify({ ...validOutput, styleDescription: "" })),
      ).toThrow(AiParseError);
    });
  });

  describe("excludeStyles field handling", () => {
    it("throws AiParseError when excludeStyles is missing", () => {
      const { excludeStyles: _e, ...rest } = validOutput;
      expect(() => parseAiResponse(JSON.stringify(rest))).toThrow(AiParseError);
    });

    it("accepts an empty string for excludeStyles", () => {
      const result = parseAiResponse(JSON.stringify({ ...validOutput, excludeStyles: "" }));
      expect(result.excludeStyles).toBe("");
    });

    it("preserves a non-empty excludeStyles value", () => {
      const result = parseAiResponse(
        JSON.stringify({ ...validOutput, excludeStyles: "acoustic, folk, country" }),
      );
      expect(result.excludeStyles).toBe("acoustic, folk, country");
    });
  });

  describe("extra keys (strict schema — exactly 6 fields required)", () => {
    it("throws AiParseError when response contains extra unknown keys", () => {
      const withExtra = { ...validOutput, extraField: "ignored" };
      expect(() => parseAiResponse(JSON.stringify(withExtra))).toThrow(AiParseError);
    });

    it("throws AiParseError when response contains multiple extra keys", () => {
      const withExtra = { ...validOutput, count: 42, debug: true };
      expect(() => parseAiResponse(JSON.stringify(withExtra))).toThrow(AiParseError);
    });
  });

  describe("error type", () => {
    it("throws AiParseError (not a generic Error) for invalid input", () => {
      try {
        parseAiResponse("bad");
      } catch (err) {
        expect(err).toBeInstanceOf(AiParseError);
        expect((err as AiParseError).name).toBe("AiParseError");
      }
    });
  });
});
