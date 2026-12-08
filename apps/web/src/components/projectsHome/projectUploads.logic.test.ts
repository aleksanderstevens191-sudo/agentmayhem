import { describe, expect, it } from "vite-plus/test";

import { bytesToBase64, projectUploadName } from "./projectUploads.logic";

describe("projectUploadName", () => {
  it.each([
    ["brief.pdf", "brief.pdf"],
    ["C:\\Users\\alek\\brief.pdf", "brief.pdf"],
    ["../../etc/passwd", "passwd"],
    ["..", "file"],
    ["   ", "file"],
    ["a\u0000b.txt", "ab.txt"],
  ])("names %j as %j", (fileName: string, expected: string) => {
    expect(projectUploadName(fileName)).toBe(expected);
  });
});

describe("bytesToBase64", () => {
  it("round-trips binary bytes larger than one chunk", () => {
    const bytes = Uint8Array.from({ length: 0x8000 * 2 + 5 }, (_, index) => index % 256);
    expect(Uint8Array.from(Buffer.from(bytesToBase64(bytes), "base64"))).toEqual(bytes);
  });
});
