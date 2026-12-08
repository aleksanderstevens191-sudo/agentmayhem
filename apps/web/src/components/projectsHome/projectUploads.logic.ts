/** Each upload crosses the WebSocket as base64 in one request, so keep it bounded. */
export const MAX_PROJECT_UPLOAD_BYTES = 10 * 1024 * 1024;

// Agents read these, so an upload with the same name must not replace them.
const RESERVED_NAMES = ["agents.md", "claude.md", "readme.md", ".gitignore"];

/**
 * Names an uploaded file at the top of the project folder: drops any path the browser
 * sent, and numbers it ("notes (2).pdf") when the name is taken or reserved.
 */
export function projectUploadName(fileName: string, taken: ReadonlySet<string>): string {
  const base =
    fileName
      .split(/[\\/]/)
      .at(-1)
      ?.replace(/[\u0000-\u001f]/g, "")
      .trim() || "file";
  const safe = base === "." || base === ".." ? "file" : base;
  const isFree = (name: string) =>
    !taken.has(name.toLowerCase()) && !RESERVED_NAMES.includes(name.toLowerCase());
  if (isFree(safe)) return safe;
  const dot = safe.lastIndexOf(".");
  const stem = dot > 0 ? safe.slice(0, dot) : safe;
  const extension = dot > 0 ? safe.slice(dot) : "";
  for (let attempt = 2; ; attempt++) {
    const candidate = `${stem} (${attempt})${extension}`;
    if (isFree(candidate)) return candidate;
  }
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}
