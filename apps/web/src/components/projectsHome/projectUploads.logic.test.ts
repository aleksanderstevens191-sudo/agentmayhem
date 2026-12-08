import { describe, expect, it } from "vite-plus/test";

import { bytesToBase64, projectUploadName } from "./projectUploads.logic";

describe("projectUploadName", () => {
  it.each([
    ["brief.pdf", [], "brief.pdf"],
    ["C:\\Users\\alek\\brief.pdf", [], "brief.pdf"],
    ["../../etc/passwd", [], "passwd"],
    ["..", [], "file"],
    ["   ", [], "file"],
    ["brief.pdf", ["brief.pdf"], "brief (2).pdf"],
    ["Brief.PDF", ["brief.pdf", "brief (2).pdf"], "Brief (3).PDF"],
    ["AGENTS.md", [], "AGENTS (2).md"],
    ["readme.md", [], "readme (2).md"],
    ["Makefile", ["makefile"], "Makefile (2)"],
  ])("names %j with %j taken as %j", (fileName, taken, expected) => {
    expect(projectUploadName(fileName, new Set(taken))).toBe(expected);
  });
});

describe("bytesToBase64", () => {
  it("round-trips binary bytes larger than one chunk", () => {
    const bytes = Uint8Array.from({ length: 0x8000 * 2 + 5 }, (_, index) => index % 256);
    expect(Uint8Array.from(Buffer.from(bytesToBase64(bytes), "base64"))).toEqual(bytes);
  });
});
