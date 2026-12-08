export type BrowserController = "human" | "agent" | "none";

export function agentBrowserCursorOpacity(active: boolean, controller: BrowserController): number {
  if (active) return 1;
  return controller === "human" ? 0.18 : 0.35;
}

/** A stable hue per thread, so parallel agents' cursors are told apart at a glance. */
export function agentCursorHue(threadId: string): number {
  let hash = 0;
  for (let index = 0; index < threadId.length; index++) {
    hash = (hash * 31 + threadId.charCodeAt(index)) | 0;
  }
  return Math.abs(hash) % 360;
}
