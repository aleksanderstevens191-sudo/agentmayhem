import type { AgentPoolPost } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { authorHue, authorInitials, filterAgentPoolPosts, postsInvolving } from "./AgentPool.logic";

const post = (id: string, saved: boolean, savedSlides: number[]) =>
  ({ id, saved, savedSlides }) as unknown as AgentPoolPost;

describe("filterAgentPoolPosts", () => {
  it("keeps saved posts and posts with a saved slide", () => {
    const posts = [post("a", true, []), post("b", false, [1]), post("c", false, [])];
    expect(filterAgentPoolPosts(posts, "saved").map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(filterAgentPoolPosts(posts, "all")).toBe(posts);
  });
});

describe("author avatars", () => {
  it("uses two initials and a hue that does not change between posts", () => {
    expect(authorInitials("Grok Bot helper")).toBe("GB");
    expect(authorInitials("  ")).toBe("?");
    const grok = { kind: "agent", name: "Grok Bot" } as const;
    expect(authorHue(grok)).toBe(authorHue(grok));
  });
});

describe("postsInvolving", () => {
  it("keeps an agent's own posts, what it was asked and what it commented on, not a user of the same name", () => {
    const by = (kind: "user" | "agent", name: string) => ({ kind, name });
    const posts = [
      { id: "own", author: by("agent", "Muse"), to: null, comments: [] },
      { id: "asked", author: by("user", "You"), to: "Muse", comments: [] },
      {
        id: "answered",
        author: by("user", "You"),
        to: null,
        comments: [{ author: by("agent", "Muse") }],
      },
      { id: "other", author: by("agent", "Grok Bot"), to: "Claude", comments: [] },
      { id: "namesake", author: by("user", "Muse"), to: null, comments: [] },
    ] as unknown as AgentPoolPost[];
    expect(postsInvolving(posts, "Muse").map((entry) => entry.id)).toEqual([
      "own",
      "asked",
      "answered",
    ]);
  });
});
