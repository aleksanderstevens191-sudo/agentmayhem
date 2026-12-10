const PINNED_START = "<!-- agentmayhem:pinned -->";
const PINNED_END = "<!-- /agentmayhem:pinned -->";

/**
 * Pinned files live in AGENTS.md as a marked block so every agent reads them, on any server,
 * without a new store. The editor shows the instructions without the block.
 */
export function splitPinnedFiles(contents: string): {
  readonly instructions: string;
  readonly pinned: ReadonlyArray<string>;
} {
  const start = contents.indexOf(PINNED_START);
  const end = start === -1 ? -1 : contents.indexOf(PINNED_END, start);
  if (start === -1 || end === -1) return { instructions: contents.trim(), pinned: [] };
  const block = contents.slice(start + PINNED_START.length, end);
  const pinned = [...block.matchAll(/^- `(.+)`$/gm)].map((match) => match[1]!);
  const instructions = [contents.slice(0, start), contents.slice(end + PINNED_END.length)]
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .join("\n\n");
  return { instructions, pinned };
}

export function joinPinnedFiles(instructions: string, pinned: ReadonlyArray<string>): string {
  const body = instructions.trim();
  const unique = [...new Set(pinned)];
  if (unique.length === 0) return body === "" ? "" : `${body}\n`;
  const block = [
    PINNED_START,
    "## Pinned files",
    "",
    "Read these files before you start any work in this project:",
    "",
    ...unique.map((path) => `- \`${path}\``),
    PINNED_END,
  ].join("\n");
  return body === "" ? `${block}\n` : `${body}\n\n${block}\n`;
}
