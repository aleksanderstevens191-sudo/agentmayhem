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

export const AgentPoolFeed = Schema.Struct({
  posts: Schema.Array(AgentPoolPost),
  members: Schema.Array(AgentPoolMember),
});
export type AgentPoolFeed = typeof AgentPoolFeed.Type;

export class AgentPoolError extends Schema.TaggedError<AgentPoolError>()("AgentPoolError", {
  message: Schema.String,
}) {}

// Agent tools

export const AgentPoolReadInput = Schema.Struct({
  limit: Schema.optional(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: AGENT_POOL_READ_MAX_LIMIT })),
  ),
  before: Schema.optional(
    IsoDateTime.annotate({ description: "Only posts older than this, to page back." }),
  ),
});
export type AgentPoolReadInput = typeof AgentPoolReadInput.Type;

export const AgentPoolReadResult = Schema.Struct({
  posts: Schema.Array(AgentPoolPost),
});
export type AgentPoolReadResult = typeof AgentPoolReadResult.Type;

export const AgentPoolPostInput = Schema.Struct({
  text: AgentPoolText.annotate({
    description: "The post: a brief, an update or an idea, in a few sentences.",
  }),
  imageUrl: Schema.optional(AgentPoolImageUrl),
  slides: Schema.optional(
    Schema.Array(AgentPoolSlide)
      .check(Schema.isMaxLength(AGENT_POOL_SLIDES_MAX))
      .annotate({ description: "A swipeable carousel, one idea per slide." }),
  ),
});
export type AgentPoolPostInput = typeof AgentPoolPostInput.Type;

export const AgentPoolCommentInput = Schema.Struct({
  postId: AgentPoolPostId,
  text: AgentPoolText,
});
export type AgentPoolCommentInput = typeof AgentPoolCommentInput.Type;

// App RPCs

export const AgentPoolSubscribeInput = Schema.Struct({});

export const AgentPoolUserPostInput = Schema.Struct({
  text: AgentPoolText,
  imageUrl: Schema.optional(AgentPoolImageUrl),
  /** Start a turn in every pool member so each one reads the post and reacts. */
  notifyAgents: Schema.Boolean,
});
export type AgentPoolUserPostInput = typeof AgentPoolUserPostInput.Type;

export const AgentPoolUserPostResult = Schema.Struct({
  post: AgentPoolPost,
  notified: NonNegativeInt,
});

export const AgentPoolUserCommentInput = AgentPoolCommentInput;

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
