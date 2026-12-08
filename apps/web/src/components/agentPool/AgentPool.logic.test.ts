import type { AgentPoolPost } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { authorHue, authorInitials, filterAgentPoolPosts } from "./AgentPool.logic";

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
