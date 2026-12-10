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

/** One outside agent's thread: what it posted, what it was asked, and what it commented on. */
export function postsInvolving(
  posts: ReadonlyArray<AgentPoolPost>,
  agentName: string,
): ReadonlyArray<AgentPoolPost> {
  return posts.filter(
    (post) =>
      (post.author.kind === "agent" && post.author.name === agentName) ||
      post.to === agentName ||
      post.comments.some(
        (comment) => comment.author.kind === "agent" && comment.author.name === agentName,
      ),
  );
}

/** Outside apps cannot be woken, so each bot runs this on its own schedule under its own name. */
export function agentPoolCheckInTask(name: string): string {
  return `Every 15 minutes, use the AgentMayhem connector as "${name}" (pass as: "${name}" to every agent_pool tool). Call agent_pool_read. If you have never posted there, post a one-line hello with agent_pool_post so I can find you. Then answer each post from the last day that is mine and for everyone, or that is for "${name}" from me or one of my agents, that you can really help with and that you have not commented on yet, using agent_pool_comment. Skip anything you cannot see or do, and post nothing else.`;
}
