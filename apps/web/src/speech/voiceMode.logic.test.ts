import { describe, expect, it } from "vite-plus/test";

import {
  END_OF_TURN_PAUSE_MS,
  INITIAL_PAUSE_STATE,
  nextPauseState,
  spokenReply,
} from "./voiceMode.logic";

const feed = (readings: ReadonlyArray<readonly [level: number, at: number]>) => {
  let state = INITIAL_PAUSE_STATE;
  const ended: number[] = [];
  for (const [level, at] of readings) {
    const next = nextPauseState(state, level, at);
    state = next.state;
    if (next.ended) ended.push(at);
  }
  return ended;
};

describe("nextPauseState", () => {
  it("ends the turn only after speech followed by a long enough pause", () => {
    expect(
      feed([
        [0.01, 0],
        [0.01, 5_000],
      ]),
    ).toEqual([]);
    expect(
      feed([
        [0.3, 0],
        [0.01, 100],
        [0.01, 100 + END_OF_TURN_PAUSE_MS - 1],
        [0.01, 100 + END_OF_TURN_PAUSE_MS],
      ]),
    ).toEqual([100 + END_OF_TURN_PAUSE_MS]);
  });

  it("restarts the pause when the person speaks again", () => {
    expect(
      feed([
        [0.3, 0],
        [0.01, 100],
        [0.3, 1_000],
        [0.01, 1_100],
        [0.01, 1_100 + END_OF_TURN_PAUSE_MS - 1],
      ]),
    ).toEqual([]);
  });
});

describe("spokenReply", () => {
  it("reads prose and drops code, links, and formatting", () => {
    expect(
      spokenReply(
        "## Done\n\nI opened **3 tabs** and found [the flight](https://x.test/f).\n\n```ts\nconst a = 1;\n```\n- Cheapest: `$212`\n\nSee https://x.test/more",
      ),
    ).toBe("Done I opened 3 tabs and found the flight. (code omitted) Cheapest: $212 See a link");
  });

  it("cuts a long reply at a sentence and says the rest is on screen", () => {
    const spoken = spokenReply("This sentence is long enough. ".repeat(80));
    expect(spoken.length).toBeLessThan(1_250);
    expect(spoken).toMatch(/enough\. The rest is on screen\.$/);
  });
});
