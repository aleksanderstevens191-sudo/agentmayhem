/** Each upload crosses the WebSocket as base64 in one request, so keep it bounded. */
export const MAX_PROJECT_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Drops any path the browser sent with an uploaded file's name. The server numbers taken names. */
export function projectUploadName(fileName: string): string {
  const base =
    fileName
      .split(/[\\/]/)
      .at(-1)
      ?.replace(/\p{Cc}/gu, "")
      .trim() || "file";
  return base === "." || base === ".." ? "file" : base;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}
