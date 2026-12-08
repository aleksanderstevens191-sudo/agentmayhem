/** Microphone level (0 to 1, from the PCM worklet) that counts as speaking. */
const SPEECH_LEVEL = 0.12;
/** Below this the person has paused. Between the two, the pause clock keeps its state. */
const QUIET_LEVEL = 0.05;
/** A pause this long after speaking ends the person's turn. */
export const END_OF_TURN_PAUSE_MS = 1_400;
const MAX_SPOKEN_CHARS = 1_200;

export interface PauseState {
  readonly heardSpeech: boolean;
  readonly quietSince: number | null;
}

export const INITIAL_PAUSE_STATE: PauseState = { heardSpeech: false, quietSince: null };

/** Folds one level reading into the pause state; `ended` once the person spoke and then paused. */
export function nextPauseState(
  state: PauseState,
  level: number,
  now: number,
): { readonly state: PauseState; readonly ended: boolean } {
  if (level >= SPEECH_LEVEL)
    return { state: { heardSpeech: true, quietSince: null }, ended: false };
  if (!state.heardSpeech || level >= QUIET_LEVEL) return { state, ended: false };
  const quietSince = state.quietSince ?? now;
  return {
    state: { heardSpeech: true, quietSince },
    ended: now - quietSince >= END_OF_TURN_PAUSE_MS,
  };
}

/** Markdown turned into something worth hearing: no code, tables, URLs, or formatting marks. */
export function spokenReply(markdown: string): string {
  const text = markdown
    .replace(/```[\s\S]*?(?:```|$)/g, " (code omitted) ")
    .replace(/^\s*\|.*\|\s*$/gm, "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "a link")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/[*_~]+/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= MAX_SPOKEN_CHARS) return text;
  const cut = text.slice(0, MAX_SPOKEN_CHARS);
  const sentenceEnd = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return `${sentenceEnd > 200 ? cut.slice(0, sentenceEnd + 1) : cut} The rest is on screen.`;
}
