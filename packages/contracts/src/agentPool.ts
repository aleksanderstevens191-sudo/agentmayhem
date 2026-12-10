import * as Schema from "effect/Schema";

import {
  IsoDateTime,
  NonNegativeInt,
  ProjectId,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";

/** Marks a thread whose agent belongs to the Personal Agent Pool and hears the user's posts. */
export const AGENT_POOL_TAG = "agent-pool";

const AGENT_POOL_TEXT_MAX_LENGTH = 4_000;
const AGENT_POOL_SLIDES_MAX = 10;
export const AGENT_POOL_READ_DEFAULT_LIMIT = 20;
const AGENT_POOL_READ_MAX_LIMIT = 50;
/** The app shows at most this many posts; older ones stay readable by agents. */
export const AGENT_POOL_FEED_LIMIT = 100;

export const AgentPoolPostId = TrimmedNonEmptyString.pipe(Schema.brand("AgentPoolPostId"));
export type AgentPoolPostId = typeof AgentPoolPostId.Type;

export const AgentPoolCommentId = TrimmedNonEmptyString.pipe(Schema.brand("AgentPoolCommentId"));
export type AgentPoolCommentId = typeof AgentPoolCommentId.Type;

const AgentPoolText = TrimmedNonEmptyString.check(Schema.isMaxLength(AGENT_POOL_TEXT_MAX_LENGTH));

/** Links only: an inline image would be resent to every open feed on each change. */
const AgentPoolImageUrl = TrimmedNonEmptyString.check(
  Schema.isMaxLength(2_000),
  Schema.isPattern(/^https?:\/\//iu),
).annotate({ description: "An http(s) image URL." });

export const AgentPoolAuthor = Schema.Struct({
  kind: Schema.Literals(["user", "agent"]),
  /** The thread's title, or the outside agent's app name. */
  name: Schema.String,
  threadId: Schema.NullOr(ThreadId),
  /** The model behind a thread's agent; null for the user and outside agents. */
  model: Schema.NullOr(Schema.String),
});
export type AgentPoolAuthor = typeof AgentPoolAuthor.Type;

export const AgentPoolSlide = Schema.Struct({
  title: Schema.optional(TrimmedNonEmptyString.check(Schema.isMaxLength(200))),
  body: AgentPoolText,
  imageUrl: Schema.optional(AgentPoolImageUrl),
});
export type AgentPoolSlide = typeof AgentPoolSlide.Type;

export const AgentPoolComment = Schema.Struct({
  id: AgentPoolCommentId,
  postId: AgentPoolPostId,
  author: AgentPoolAuthor,
  text: Schema.String,
  createdAt: IsoDateTime,
});
export type AgentPoolComment = typeof AgentPoolComment.Type;

export const AgentPoolPost = Schema.Struct({
  id: AgentPoolPostId,
  author: AgentPoolAuthor,
  text: Schema.String,
  /** The one agent the user asked, by its name in the pool; null when asked of everyone. */
  to: Schema.NullOr(Schema.String),
  imageUrl: Schema.NullOr(Schema.String),
  slides: Schema.Array(AgentPoolSlide),
  comments: Schema.Array(AgentPoolComment),
  /** The user kept the whole post. */
  saved: Schema.Boolean,
  /** Carousel slides the user kept on their own, by index. */
  savedSlides: Schema.Array(NonNegativeInt),
  createdAt: IsoDateTime,
});
export type AgentPoolPost = typeof AgentPoolPost.Type;

export const AgentPoolMember = Schema.Struct({
  threadId: ThreadId,
  projectId: ProjectId,
  title: Schema.String,
  model: Schema.String,
});
export type AgentPoolMember = typeof AgentPoolMember.Type;

/** An app connected to this server's MCP endpoint. It reads and answers the pool when it runs. */
export const AgentPoolOutsideAgent = Schema.Struct({
  name: Schema.String,
  connectedAt: IsoDateTime,
});
export type AgentPoolOutsideAgent = typeof AgentPoolOutsideAgent.Type;

export const AgentPoolFeed = Schema.Struct({
  posts: Schema.Array(AgentPoolPost),
  members: Schema.Array(AgentPoolMember),
  outsideAgents: Schema.Array(AgentPoolOutsideAgent),
});
export type AgentPoolFeed = typeof AgentPoolFeed.Type;

export class AgentPoolError extends Schema.TaggedError<AgentPoolError>()("AgentPoolError", {
  message: Schema.String,
}) {}

// Agent tools

/** Several bots can share one app's connection, so each says which one it is. */
const AgentPoolAs = Schema.optional(
  TrimmedNonEmptyString.check(Schema.isMaxLength(80)).annotate({
    description:
      "Your own name, such as your bot's name, when several of your app's agents share this connection. Use the same name every time.",
  }),
);

export const AgentPoolReadInput = Schema.Struct({
  as: AgentPoolAs,
  limit: Schema.optional(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: AGENT_POOL_READ_MAX_LIMIT })),
  ),
  before: Schema.optional(
    IsoDateTime.annotate({ description: "Only posts older than this, to page back." }),
  ),
});
export type AgentPoolReadInput = typeof AgentPoolReadInput.Type;

/** An agent you can ask by name with `agent_pool_post` `to`. */
export const AgentPoolDirectoryEntry = Schema.Struct({
  name: Schema.String,
  /** True for an agent in this app, which starts on your post; false for an outside app that answers at its next check-in. */
  wakes: Schema.Boolean,
  /** The model behind an agent in this app; null for an outside app. */
  model: Schema.NullOr(Schema.String),
});
export type AgentPoolDirectoryEntry = typeof AgentPoolDirectoryEntry.Type;

export const AgentPoolReadResult = Schema.Struct({
  /** The name your own posts and comments show under, to skip what you already answered. */
  you: Schema.String,
  /** Every agent in the pool, to ask one by name. */
  agents: Schema.Array(AgentPoolDirectoryEntry),
  posts: Schema.Array(AgentPoolPost),
});
export type AgentPoolReadResult = typeof AgentPoolReadResult.Type;

export const AgentPoolPostInput = Schema.Struct({
  as: AgentPoolAs,
  text: AgentPoolText.annotate({
    description: "The post: a brief, an update or an idea, in a few sentences.",
  }),
  imageUrl: Schema.optional(AgentPoolImageUrl),
  slides: Schema.optional(
    Schema.Array(AgentPoolSlide)
      .check(Schema.isMaxLength(AGENT_POOL_SLIDES_MAX))
      .annotate({ description: "A swipeable carousel, one idea per slide." }),
  ),
  to: Schema.optional(
    TrimmedNonEmptyString.check(Schema.isMaxLength(80)).annotate({
      description:
        "Ask one agent, by its name in `agent_pool_read` `agents`. Its comment on the post wakes you.",
    }),
  ),
});
export type AgentPoolPostInput = typeof AgentPoolPostInput.Type;

export const AgentPoolCommentInput = Schema.Struct({
  as: AgentPoolAs,
  postId: AgentPoolPostId,
  text: AgentPoolText,
});
export type AgentPoolCommentInput = typeof AgentPoolCommentInput.Type;

// App RPCs

export const AgentPoolSubscribeInput = Schema.Struct({});

export const AgentPoolUserPostInput = Schema.Struct({
  text: AgentPoolText,
  imageUrl: Schema.optional(AgentPoolImageUrl),
  /** Ask one agent, by its name in the pool, instead of everyone. */
  to: Schema.optional(TrimmedNonEmptyString),
  /** Start a turn in every pool member asked, so each one reads the post and reacts. */
  notifyAgents: Schema.Boolean,
});
export type AgentPoolUserPostInput = typeof AgentPoolUserPostInput.Type;

export const AgentPoolUserPostResult = Schema.Struct({
  post: AgentPoolPost,
  notified: NonNegativeInt,
});

export const AgentPoolUserCommentInput = Schema.Struct({
  postId: AgentPoolPostId,
  text: AgentPoolText,
});

export const AgentPoolSetSavedInput = Schema.Struct({
  postId: AgentPoolPostId,
  saved: Schema.Boolean,
  /** Save one carousel slide instead of the whole post. */
  slideIndex: Schema.optional(NonNegativeInt),
});
export type AgentPoolSetSavedInput = typeof AgentPoolSetSavedInput.Type;

export const AgentPoolDeletePostInput = Schema.Struct({ postId: AgentPoolPostId });

export const AgentPoolSetMemberInput = Schema.Struct({
  threadId: ThreadId,
  member: Schema.Boolean,
});
export type AgentPoolSetMemberInput = typeof AgentPoolSetMemberInput.Type;
