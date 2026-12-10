import { describe, expect, it } from "vite-plus/test";

import { joinPinnedFiles, splitPinnedFiles } from "./projectPins.logic";

describe("project pins in AGENTS.md", () => {
  it("round-trips instructions and pinned files", () => {
    const contents = joinPinnedFiles("Be brief.", ["notes.md", "data/2026 plan.pdf", "notes.md"]);
    expect(splitPinnedFiles(contents)).toEqual({
      instructions: "Be brief.",
      pinned: ["notes.md", "data/2026 plan.pdf"],
    });
  });

  it("keeps text written after the block", () => {
    const contents = `${joinPinnedFiles("Intro.", ["a.md"])}\nAdded later by hand.\n`;
    expect(splitPinnedFiles(contents)).toEqual({
      instructions: "Intro.\n\nAdded later by hand.",
      pinned: ["a.md"],
    });
  });

  it("drops the block when nothing is pinned", () => {
    expect(joinPinnedFiles("Be brief.", [])).toBe("Be brief.\n");
    expect(joinPinnedFiles("", [])).toBe("");
    expect(splitPinnedFiles("No block here.\n")).toEqual({
      instructions: "No block here.",
      pinned: [],
    });
  });
});
