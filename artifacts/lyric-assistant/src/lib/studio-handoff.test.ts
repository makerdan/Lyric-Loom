import { describe, it, expect, beforeEach } from "vitest";
import {
  STUDIO_BRANCH_KEY,
  STUDIO_LOAD_KEY,
  consumeStudioLoadPayload,
  peekStudioLoadPayload,
  setStudioLoadPayload,
  type StudioLoadPayload,
} from "./studio-handoff";

const samplePayload: StudioLoadPayload = {
  id: 42,
  songTitle: "Test",
  keywordStyles: "lo-fi",
  styleDescription: "chill",
  lyrics: "[Verse 1]\nHello",
  notes: "",
  excludeStyles: "",
};

describe("studio-handoff", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("setStudioLoadPayload writes a JSON payload and clears stale branch hint", () => {
    sessionStorage.setItem(STUDIO_BRANCH_KEY, "99");
    setStudioLoadPayload(samplePayload);
    expect(JSON.parse(sessionStorage.getItem(STUDIO_LOAD_KEY)!)).toEqual(samplePayload);
    expect(sessionStorage.getItem(STUDIO_BRANCH_KEY)).toBeNull();
  });

  it("setStudioLoadPayload writes branchId when provided", () => {
    setStudioLoadPayload(samplePayload, { branchId: 7 });
    expect(sessionStorage.getItem(STUDIO_BRANCH_KEY)).toBe("7");
  });

  it("peekStudioLoadPayload returns parsed payload without removing it", () => {
    setStudioLoadPayload(samplePayload);
    const peeked = peekStudioLoadPayload();
    expect(peeked).toEqual(samplePayload);
    expect(sessionStorage.getItem(STUDIO_LOAD_KEY)).not.toBeNull();
  });

  it("peek / consume return null when nothing is stashed", () => {
    expect(peekStudioLoadPayload()).toBeNull();
    expect(consumeStudioLoadPayload()).toBeNull();
  });

  it("consumeStudioLoadPayload reads and removes the payload", () => {
    setStudioLoadPayload(samplePayload);
    expect(consumeStudioLoadPayload()).toEqual(samplePayload);
    expect(sessionStorage.getItem(STUDIO_LOAD_KEY)).toBeNull();
    expect(consumeStudioLoadPayload()).toBeNull();
  });

  it("peek returns null on corrupt JSON", () => {
    sessionStorage.setItem(STUDIO_LOAD_KEY, "{not json");
    expect(peekStudioLoadPayload()).toBeNull();
  });
});
