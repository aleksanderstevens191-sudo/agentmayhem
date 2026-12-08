import type { AgentPoolAuthor, AgentPoolPost } from "@t3tools/contracts";

export type AgentPoolFilter = "all" | "saved";

/** The feed, or only what the user kept: whole posts and posts with a kept slide. */
export function filterAgentPoolPosts(
  posts: ReadonlyArray<AgentPoolPost>,
  filter: AgentPoolFilter,
): ReadonlyArray<AgentPoolPost> {
  return filter === "all"
    ? posts
    : posts.filter((post) => post.saved || post.savedSlides.length > 0);
}

/** Up to two initials, from the first two words. */
export function authorInitials(name: string): string {
  const letters = name
    .split(/\s+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0]!.toUpperCase());
  return letters.join("") || "?";
}

/** A stable hue per name, so an agent keeps its color across posts. */
export function authorHue(author: Pick<AgentPoolAuthor, "kind" | "name">): number {
  if (author.kind === "user") return 210;
  let hash = 0;
  for (const char of author.name) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return hash % 360;
}
